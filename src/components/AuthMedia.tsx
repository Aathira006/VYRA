import React, { useEffect, useState } from 'react';
import { Film, Image as ImageIcon, Loader2, Volume2 } from 'lucide-react';
import { fetchAuthenticatedMediaBlobUrl } from '../lib/api';

function useAuthMediaUrl(mediaId?: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!mediaId) {
      setUrl(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);

    fetchAuthenticatedMediaBlobUrl(mediaId)
      .then((blobUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdUrl = blobUrl;
        setUrl(blobUrl);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load media');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [mediaId]);

  return { url, loading, error };
}

export const AuthImage: React.FC<{
  mediaId?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}> = ({ mediaId, alt, className = 'w-full h-full object-cover', fallbackLabel }) => {
  const { url, loading, error } = useAuthMediaUrl(mediaId);

  if (!mediaId || error) {
    return (
      <div className="w-full h-full bg-[#161622] flex flex-col items-center justify-center text-[#6E6E85] gap-1.5 p-3">
        <ImageIcon className="w-5 h-5" />
        {fallbackLabel && <span className="text-xs text-center truncate max-w-full">{fallbackLabel}</span>}
      </div>
    );
  }
  if (loading || !url) {
    return (
      <div className="w-full h-full bg-[#161622] flex items-center justify-center text-[#6E6E85]">
        <Loader2 className="w-4 h-4 animate-spin" />
      </div>
    );
  }
  return <img src={url} alt={alt} referrerPolicy="no-referrer" className={className} />;
};

export const AuthVideo: React.FC<{
  mediaId?: string | null;
  className?: string;
  controls?: boolean;
  poster?: string;
}> = ({ mediaId, className = 'w-full h-full object-contain bg-black', controls = true, poster }) => {
  const { url, loading, error } = useAuthMediaUrl(mediaId);

  if (!mediaId) {
    return (
      <div className="w-full h-full bg-[#0C0C12] flex flex-col items-center justify-center text-[#6E6E85] gap-2 p-4">
        <Film className="w-6 h-6" />
        <span className="text-xs">No video rendered yet</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="w-full h-full bg-[#0C0C12] flex flex-col items-center justify-center text-[#F87171] gap-2 p-4">
        <Film className="w-5 h-5" />
        <span className="text-xs text-center">{error}</span>
      </div>
    );
  }
  if (loading || !url) {
    return (
      <div className="w-full h-full bg-[#0C0C12] flex flex-col items-center justify-center text-[#9B9BB0] gap-2 p-4">
        <Loader2 className="w-5 h-5 animate-spin text-[#A78BFA]" />
        <span className="text-xs">Loading video</span>
      </div>
    );
  }
  return <video src={url} controls={controls} playsInline poster={poster} className={className} />;
};

export const AuthAudio: React.FC<{
  mediaId?: string | null;
  autoPlay?: boolean;
  className?: string;
}> = ({ mediaId, autoPlay = false, className = 'w-full h-9' }) => {
  const { url, loading, error } = useAuthMediaUrl(mediaId);

  if (!mediaId) return null;
  if (error) {
    return <p className="text-xs text-[#F87171]">{error}</p>;
  }
  if (loading || !url) {
    return (
      <div className="flex items-center gap-2 text-xs text-[#9B9BB0] py-1.5">
        <Volume2 className="w-3.5 h-3.5 text-[#A78BFA]" />
        <span>Loading audio</span>
      </div>
    );
  }
  return <audio src={url} controls autoPlay={autoPlay} className={className} />;
};
