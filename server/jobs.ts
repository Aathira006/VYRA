import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { JOBS_ROOT, isSafeId } from './storage.ts';

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface StudioJob {
  id: string;
  ownerId: string;
  projectId: string;
  kind: 'scene_render' | 'voice_synth' | 'project_stitch';
  label: string;
  status: JobStatus;
  completedSteps: number;
  totalSteps: number;
  result?: Record<string, unknown>;
  error?: string;
  errorCode?: string;
  createdAt: string;
  updatedAt: string;
}

const activeJobs = new Map<string, StudioJob>();

function userJobsPath(uid: string): string {
  if (!isSafeId(uid)) throw new Error('Invalid user ID.');
  const target = path.resolve(JOBS_ROOT, `${uid}.json`);
  if (!target.startsWith(JOBS_ROOT + path.sep)) {
    throw new Error('Invalid jobs path.');
  }
  return target;
}

function loadUserJobs(uid: string): StudioJob[] {
  const file = userJobsPath(uid);
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as StudioJob[];
  } catch {
    return [];
  }
}

function persistUserJobs(uid: string, jobs: StudioJob[]): void {
  const file = userJobsPath(uid);
  const trimmed = jobs.slice(0, 60);
  fs.writeFileSync(file, JSON.stringify(trimmed, null, 2));
}

export function createJob(params: {
  ownerId: string;
  projectId: string;
  kind: StudioJob['kind'];
  label: string;
  totalSteps: number;
}): StudioJob {
  const now = new Date().toISOString();
  const job: StudioJob = {
    id: crypto.randomUUID(),
    ownerId: params.ownerId,
    projectId: params.projectId,
    kind: params.kind,
    label: params.label,
    status: 'queued',
    completedSteps: 0,
    totalSteps: Math.max(1, params.totalSteps),
    createdAt: now,
    updatedAt: now,
  };

  activeJobs.set(job.id, job);
  const existing = loadUserJobs(params.ownerId).filter((j) => j.id !== job.id);
  persistUserJobs(params.ownerId, [job, ...existing]);
  return job;
}

export function updateJob(
  ownerId: string,
  jobId: string,
  patch: Partial<Pick<StudioJob, 'status' | 'completedSteps' | 'totalSteps' | 'label' | 'result' | 'error' | 'errorCode'>>
): StudioJob | null {
  const existingList = loadUserJobs(ownerId);
  const found = activeJobs.get(jobId) || existingList.find((j) => j.id === jobId);
  if (!found || found.ownerId !== ownerId) return null;

  const updated: StudioJob = {
    ...found,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  activeJobs.set(jobId, updated);
  const nextList = [updated, ...existingList.filter((j) => j.id !== jobId)];
  persistUserJobs(ownerId, nextList);
  return updated;
}

export function getJob(ownerId: string, jobId: string): StudioJob | null {
  const mem = activeJobs.get(jobId);
  if (mem && mem.ownerId === ownerId) return mem;
  const disk = loadUserJobs(ownerId).find((j) => j.id === jobId);
  return disk && disk.ownerId === ownerId ? disk : null;
}

export function listJobs(ownerId: string, projectId?: string): StudioJob[] {
  const jobs = loadUserJobs(ownerId);
  const merged = new Map<string, StudioJob>();
  for (const j of jobs) merged.set(j.id, j);
  for (const j of activeJobs.values()) {
    if (j.ownerId === ownerId) merged.set(j.id, j);
  }
  const all = Array.from(merged.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return projectId ? all.filter((j) => j.projectId === projectId) : all;
}
