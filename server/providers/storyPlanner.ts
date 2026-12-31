import fs from 'fs';
import { ai } from './gemini.ts';
import { getUserMediaPath } from '../storage.ts';
import { BUILTIN_VOICES, estimateSceneCount } from '../../src/shared/catalog.ts';

export interface StoryCharacterPlan {
  tempId: string;
  existingCharacterId?: string | null;
  name: string;
  role: string;
  appearance: string;
  personality: string;
  voiceId: string;
}

export interface DialogueLinePlan {
  speaker: string;
  voiceId: string;
  emotion: string;
  text: string;
}

export interface StoryScenePlan {
  order: number;
  title: string;
  description: string;
  visualPrompt: string;
  cameraDirection: string;
  motionPreset: 'zoom_in' | 'zoom_out' | 'pan_right' | 'pan_left';
  narration: string;
  dialogueLines: DialogueLinePlan[];
  characterNames: string[];
  durationSec: number;
  suggestedVoiceId: string;
  emotion: string;
}

export interface StoryPlanResult {
  projectTitle: string;
  logline: string;
  detectedLanguage: string;
  totalEstimatedDurationSec: number;
  characters: StoryCharacterPlan[];
  scenes: StoryScenePlan[];
}

export interface PlanStoryInput {
  uid: string;
  prompt: string;
  theme: string;
  visualStyle: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  targetDurationSec: number;
  language: string;
  videoEngine: 'gemini-omni-1.2-flash' | 'ffmpeg-cinema-reel';
  existingCharacters?: Array<{
    id: string;
    name: string;
    role: string;
    appearance: string;
    personality: string;
    defaultVoiceId: string;
  }>;
  attachmentMediaIds?: string[];
}

export async function planStoryToScenes(input: PlanStoryInput): Promise<StoryPlanResult> {
  const clampedDuration = Math.max(40, Math.min(1200, Math.round(input.targetDurationSec)));
  const maxScenes = input.videoEngine === 'gemini-omni-1.2-flash' ? 120 : 120;
  const targetScenes = Math.min(maxScenes, estimateSceneCount(clampedDuration, input.videoEngine));
  const avgSceneSec = Math.max(4, Math.min(15, Math.round(clampedDuration / targetScenes)));

  const voiceCatalogText = BUILTIN_VOICES.map(
    (v) => `- ${v.id}: ${v.name} (${v.category}) — ${v.description}`
  ).join('\n');

  const existingCharsText =
    input.existingCharacters && input.existingCharacters.length > 0
      ? input.existingCharacters
          .map(
            (c) =>
              `- existingId="${c.id}" name="${c.name}" role="${c.role}" appearance="${c.appearance}" personality="${c.personality}" voiceId="${c.defaultVoiceId}"`
          )
          .join('\n')
      : 'None supplied.';

  const contentBlocks: Array<Record<string, unknown>> = [];

  // Attach real uploaded documents/images so Gemini reads them directly
  const attachedIds = (input.attachmentMediaIds || []).slice(0, 8);
  let textDocumentsContext = '';
  for (const mediaId of attachedIds) {
    const fileInfo = getUserMediaPath(input.uid, mediaId);
    if (!fileInfo) continue;
    const { meta, filePath } = fileInfo;
    if (meta.sizeBytes > 12 * 1024 * 1024) continue;

    if (meta.mimeType === 'application/pdf') {
      const data = fs.readFileSync(filePath).toString('base64');
      contentBlocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data,
      });
    } else if (meta.kind === 'image' && ['image/png', 'image/jpeg', 'image/webp'].includes(meta.mimeType)) {
      const data = fs.readFileSync(filePath).toString('base64');
      contentBlocks.push({
        type: 'image',
        mime_type: meta.mimeType,
        data,
      });
    } else if (meta.mimeType === 'text/plain' || meta.mimeType === 'text/markdown') {
      const textContent = fs.readFileSync(filePath, 'utf-8').slice(0, 20_000);
      textDocumentsContext += `\n--- Uploaded Script (${meta.originalName}) ---\n${textContent}\n`;
    }
  }

  const promptText = `You are a veteran film director, screenwriter, and AI storyboard architect.
Plan a complete, cohesive multi-scene video production for the following request.

Theme: ${input.theme}
Visual Style: ${input.visualStyle}
Aspect Ratio: ${input.aspectRatio}
Language for narration & dialogue: ${input.language}
Target Total Duration: ${clampedDuration} seconds (~${Math.round(clampedDuration / 60 * 10) / 10} minutes)
Target Scene Count: ${targetScenes} scenes (roughly ${avgSceneSec} seconds each, between 4 and 15 seconds per scene)

Available Built-in Voices (use exact voice IDs):
${voiceCatalogText}

Reusable Characters From User's Library (reuse matching characters with their exact appearance and voiceId):
${existingCharsText}

User Story / Prompt:
${input.prompt.trim() || '(Create an evocative story inspired by the attached reference files and chosen theme.)'}
${textDocumentsContext}

Directions:
1. Understand the full story arc (opening hook, rising tension, turning point, resolution).
2. Identify every speaking or featured character. Keep visual appearance descriptors consistent across every scene prompt so character faces, clothing, hair, and age stay coherent.
3. Produce exactly ${targetScenes} scenes whose durations sum closely to ${clampedDuration} seconds.
4. For every scene, write a vivid, cinematic visualPrompt (ready for an AI video model like Veo/Omni Flash or storyboard illustrator), concise cameraDirection, motionPreset (one of zoom_in, zoom_out, pan_right, pan_left), narration text in ${input.language}, optional dialogueLines with speaker name, assigned voiceId, emotion, and spoken line in ${input.language}.
5. Keep narration and dialogue concise enough to actually fit comfortably inside each scene's durationSec.
6. Return clean JSON matching the requested schema.`;

  contentBlocks.push({ type: 'text', text: promptText });

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: contentBlocks as unknown as string,
    store: false,
    system_instruction:
      'You are VYRA AI Studio\'s film director and story planner. Output strictly valid JSON conforming to the schema. Keep every scene concrete, visually compelling, emotionally resonant, and consistent in character appearance.',
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          projectTitle: { type: 'string' },
          logline: { type: 'string' },
          detectedLanguage: { type: 'string' },
          characters: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tempId: { type: 'string' },
                existingCharacterId: { type: 'string' },
                name: { type: 'string' },
                role: { type: 'string' },
                appearance: { type: 'string' },
                personality: { type: 'string' },
                voiceId: { type: 'string' },
              },
              required: ['tempId', 'name', 'role', 'appearance', 'personality', 'voiceId'],
            },
          },
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                order: { type: 'integer' },
                title: { type: 'string' },
                description: { type: 'string' },
                visualPrompt: { type: 'string' },
                cameraDirection: { type: 'string' },
                motionPreset: {
                  type: 'string',
                  enum: ['zoom_in', 'zoom_out', 'pan_right', 'pan_left'],
                },
                narration: { type: 'string' },
                dialogueLines: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      speaker: { type: 'string' },
                      voiceId: { type: 'string' },
                      emotion: { type: 'string' },
                      text: { type: 'string' },
                    },
                    required: ['speaker', 'voiceId', 'emotion', 'text'],
                  },
                },
                characterNames: {
                  type: 'array',
                  items: { type: 'string' },
                },
                durationSec: { type: 'integer' },
                suggestedVoiceId: { type: 'string' },
                emotion: { type: 'string' },
              },
              required: [
                'order',
                'title',
                'description',
                'visualPrompt',
                'cameraDirection',
                'motionPreset',
                'narration',
                'dialogueLines',
                'characterNames',
                'durationSec',
                'suggestedVoiceId',
                'emotion',
              ],
            },
          },
        },
        required: ['projectTitle', 'logline', 'detectedLanguage', 'characters', 'scenes'],
      },
    },
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('The story planner returned an empty response.');
  }

  const parsed = JSON.parse(rawJson) as {
    projectTitle: string;
    logline: string;
    detectedLanguage: string;
    characters: StoryCharacterPlan[];
    scenes: StoryScenePlan[];
  };

  const validVoiceIds = new Set(BUILTIN_VOICES.map((v) => v.id));
  const fallbackVoice = BUILTIN_VOICES[0].id;

  const characters = (parsed.characters || []).map((c, idx) => ({
    ...c,
    tempId: c.tempId || `char_${idx + 1}`,
    voiceId: validVoiceIds.has(c.voiceId) ? c.voiceId : fallbackVoice,
  }));

  const scenes = (parsed.scenes || []).map((s, idx) => ({
    ...s,
    order: idx + 1,
    durationSec: Math.max(4, Math.min(20, Math.round(s.durationSec || avgSceneSec))),
    motionPreset: (['zoom_in', 'zoom_out', 'pan_right', 'pan_left'].includes(s.motionPreset)
      ? s.motionPreset
      : (['zoom_in', 'pan_right', 'zoom_out', 'pan_left'] as const)[idx % 4]),
    suggestedVoiceId: validVoiceIds.has(s.suggestedVoiceId) ? s.suggestedVoiceId : fallbackVoice,
    dialogueLines: (s.dialogueLines || []).map((d) => ({
      ...d,
      voiceId: validVoiceIds.has(d.voiceId) ? d.voiceId : fallbackVoice,
    })),
  }));

  const totalEstimatedDurationSec = scenes.reduce((sum, s) => sum + s.durationSec, 0);

  return {
    projectTitle: parsed.projectTitle || 'Untitled Story',
    logline: parsed.logline || '',
    detectedLanguage: parsed.detectedLanguage || input.language,
    totalEstimatedDurationSec,
    characters,
    scenes,
  };
}
