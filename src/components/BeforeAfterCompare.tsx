import { useState, type ChangeEvent } from 'react';
import { Camera, CheckCircle2, Columns2, Upload } from 'lucide-react';
import type { ProofPhotos } from '../types/civic';
import { compressImageFile, formatRelativeTime } from '../lib/geoUtils';

interface BeforeAfterCompareProps {
  proof: ProofPhotos;
  onUpdateProof: (nextProof: ProofPhotos) => Promise<void> | void;
  disabled?: boolean;
}

export function BeforeAfterCompare({ proof, onUpdateProof, disabled }: BeforeAfterCompareProps) {
  const [sliderPct, setSliderPct] = useState(50);
  const [uploading, setUploading] = useState<'before' | 'after' | null>(null);
  const [viewMode, setViewMode] = useState<'side-by-side' | 'slider'>('side-by-side');

  const handleFileChange = async (slot: 'before' | 'after', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(slot);
    try {
      const dataUrl = await compressImageFile(file);
      const now = new Date().toISOString();
      if (slot === 'before') {
        await onUpdateProof({
          ...proof,
          beforeUrl: dataUrl,
          beforeCaption: file.name,
          beforeUploadedAt: now,
        });
      } else {
        await onUpdateProof({
          ...proof,
          afterUrl: dataUrl,
          afterCaption: file.name,
          afterUploadedAt: now,
        });
      }
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  };

  const bothUploaded = Boolean(proof.beforeUrl && proof.afterUrl);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Visual Proof of Service (Before & After)
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {bothUploaded
              ? 'Both pre-dispatch and post-completion photos verified.'
              : 'Upload Before and After field photographs to confirm service completion.'}
          </p>
        </div>

        {bothUploaded && (
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('side-by-side')}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                viewMode === 'side-by-side'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Side by Side
            </button>
            <button
              type="button"
              onClick={() => setViewMode('slider')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 ${
                viewMode === 'slider'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              Compare Slider
            </button>
          </div>
        )}
      </div>

      {bothUploaded && viewMode === 'slider' ? (
        <div className="space-y-2">
          <div className="relative w-full h-56 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 select-none">
            <img
              src={proof.afterUrl}
              alt="After service completion"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
            >
              <img
                src={proof.beforeUrl}
                alt="Before service dispatch"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white shadow"
              style={{ left: `${sliderPct}%` }}
            />
            <div className="absolute bottom-2 left-2 bg-slate-900/80 text-white text-[11px] font-mono px-2 py-0.5 rounded">
              Before
            </div>
            <div className="absolute bottom-2 right-2 bg-emerald-700/90 text-white text-[11px] font-mono px-2 py-0.5 rounded">
              After
            </div>
          </div>
          <input
            type="range"
            min={5}
            max={95}
            value={sliderPct}
            onChange={(e) => setSliderPct(Number(e.target.value))}
            aria-label="Compare before and after photo"
            className="w-full accent-blue-600"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(['before', 'after'] as const).map((slot) => {
            const url = slot === 'before' ? proof.beforeUrl : proof.afterUrl;
            const caption = slot === 'before' ? proof.beforeCaption : proof.afterCaption;
            const ts = slot === 'before' ? proof.beforeUploadedAt : proof.afterUploadedAt;

            return (
              <div
                key={slot}
                className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-slate-50/60 dark:bg-slate-950/60 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 capitalize">
                    {slot} Photo
                  </span>
                  {url ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  ) : (
                    <span className="text-slate-400">Pending</span>
                  )}
                </div>

                {url ? (
                  <div className="space-y-1.5">
                    <div className="aspect-[16/10] w-full rounded overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
                      <img
                        src={url}
                        alt={`${slot} inspection evidence`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {caption || 'Uploaded photo'} {ts ? `· ${formatRelativeTime(ts)}` : ''}
                    </div>
                  </div>
                ) : (
                  <div className="aspect-[16/10] w-full rounded border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center text-slate-400 gap-1.5">
                    <Camera className="w-5 h-5" />
                    <span className="text-xs">No {slot} photo uploaded</span>
                  </div>
                )}

                <label
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer ${
                    disabled ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploading === slot ? 'Uploading...' : url ? `Replace ${slot}` : `Upload ${slot}`}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={disabled || uploading !== null}
                    onChange={(e) => handleFileChange(slot, e)}
                    className="sr-only"
                  />
                </label>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
