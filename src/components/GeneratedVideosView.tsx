import React, { useState } from 'react';
import { Download, Film, Loader2 } from 'lucide-react';
import { formatDuration, VIDEO_ENGINES } from '../shared/catalog';
import { downloadAuthenticatedMedia } from '../lib/api';
import type { GeneratedVideoRecord, ProjectRecord } from '../lib/firestoreStore';
import { AuthVideo } from './AuthMedia';

export const GeneratedVideosView: React.FC<{
  videos: GeneratedVideoRecord[];
  projects: ProjectRecord[];
  onOpenProject: (project: ProjectRecord) => void;
  onGoCreate: () => void;
}> = ({ videos, projects, onOpenProject, onGoCreate }) => {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async (video: GeneratedVideoRecord) => {
    setDownloadingId(video.id);
    setError(null);
    try {
      const safeName = video.title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'vyra-video';
      await downloadAuthenticatedMedia(video.mediaId, `${safeName}.mp4`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white">
          Generated Videos
        </h1>
        <p className="text-sm text-[#9B9BB0] mt-1">
          Play, download, and revisit every completed MP4 assembled in your private workspace.
        </p>
      </div>

      {error && (
        <p className="text-xs text-[#F87171] bg-[#2B151A] border border-[#5B222C] rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {videos.length === 0 ? (
        <div className="bg-[#12121A] border border-[#232333] rounded-xl p-10 text-center space-y-3">
          <Film className="w-7 h-7 text-[#6E6E85] mx-auto" />
          <h3 className="font-display text-lg font-medium text-white">No exported films yet</h3>
          <p className="text-sm text-[#9B9BB0] max-w-md mx-auto">
            Once you render your scenes and click Combine into Final Video, the real downloadable MP4 appears here.
          </p>
          <button
            onClick={onGoCreate}
            className="mt-2 px-4 py-2 text-sm font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer"
          >
            Go to Create Video
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {videos.map((video) => {
            const linkedProject = projects.find((p) => p.id === video.projectId);
            const engine = VIDEO_ENGINES.find((e) => e.id === video.videoEngine);
            return (
              <article
                key={video.id}
                className="bg-[#12121A] border border-[#232333] rounded-xl overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-black border-b border-[#232333]">
                  <AuthVideo mediaId={video.mediaId} />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-medium text-white">{video.title}</h3>
                    <p className="text-xs text-[#9B9BB0] mt-1">
                      <span>{video.theme}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{video.aspectRatio}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">
                        {formatDuration(video.durationSec)}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">{video.sceneCount} scenes</span>
                    </p>
                    <p className="text-xs text-[#6E6E85] mt-1">
                      Rendered with {engine?.name || video.videoEngine}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleDownload(video)}
                      disabled={downloadingId === video.id}
                      className="flex-1 h-9 px-3 text-xs font-medium bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-lg cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {downloadingId === video.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Download MP4</span>
                    </button>
                    {linkedProject && (
                      <button
                        onClick={() => onOpenProject(linkedProject)}
                        className="h-9 px-3 text-xs font-medium bg-[#1E1E2C] hover:bg-[#2A2A3D] text-white border border-[#303046] rounded-lg cursor-pointer"
                      >
                        Edit scenes
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
