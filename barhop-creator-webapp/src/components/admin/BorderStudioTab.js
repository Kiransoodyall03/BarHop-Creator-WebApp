import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpTrayIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
  EyeIcon,
  EyeSlashIcon,
} from '@heroicons/react/24/outline';
import {
  BrandInput,
  BrandLabel,
  BrandSelect,
  BrandSpinner,
  PANEL,
  WELL,
  brandButton,
} from '../ui/Brand';
import { useError } from '../../context/ErrorContext';
import { useAuth } from '../../context/AuthContext';
import {
  validateBorderArt,
  suggestSlice,
} from '../../lib/borderArtValidation';
import {
  cardBorderSwatchStyle,
  cardBorderWrapStyle,
  normalizeBorder,
} from '../../data/cardBorders';
import {
  listenToBorderCatalog,
  publishBorderCatalog,
  uploadBorderArt,
} from '../../firebase/borderCatalogService';

// ─────────────────────────────────────────────────────────────────────────────
// Border Studio — upload frame art, check it, see it, publish it.
//
// The whole point of this tab is that adding a border is a DATA change: art
// goes to Cloudinary, the entry goes to borderCatalog/current, and both apps
// pick it up on next launch. Nothing here requires a deploy of either app.
//
// The checks run against the decoded pixels BEFORE the upload, using the same
// module the CLI uses (src/lib/borderArtValidation.js), so what passes here
// passes there and vice versa.
// ─────────────────────────────────────────────────────────────────────────────

const BLANK = {
  key: '',
  name: '',
  description: '',
  kind: 'card',
  minTier: 'pro',
  ringWidth: 2,
  ringColor: '#C9A227',
  glowColor: '#C9A227',
  glowRadius: 20,
  glowOpacity: 0.45,
  glowOn: true,
  artWidth: 22,
  slice: 96,
};

/** Decodes a File into RGBA pixels + a preview URL, via an offscreen canvas. */
function decodeImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      try {
        const { data, width, height } = ctx.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        );
        resolve({ image: { width, height, data }, url });
      } catch (error) {
        URL.revokeObjectURL(url);
        reject(error);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

/** Turns the form into the border spec that gets persisted. */
function formToBorder(form, artUrl) {
  return normalizeBorder({
    key: form.key.trim(),
    name: form.name.trim() || form.key.trim(),
    description: form.description.trim(),
    kind: form.kind,
    minTier: form.minTier,
    ring: { width: Number(form.ringWidth), color: form.ringColor },
    glow: form.glowOn
      ? {
          color: form.glowColor,
          radius: Number(form.glowRadius),
          opacity: Number(form.glowOpacity),
        }
      : null,
    gradient: null,
    pulse: null,
    artwork: artUrl
      ? {
          url: artUrl,
          size: Number(form.canvasSize) || 512,
          slice: Number(form.slice),
          width: Number(form.artWidth),
        }
      : null,
  });
}

function CheckRow({ check }) {
  const Icon = check.passed
    ? CheckCircleIcon
    : check.level === 'error'
      ? XCircleIcon
      : ExclamationTriangleIcon;
  const tone = check.passed
    ? 'text-emerald-400'
    : check.level === 'error'
      ? 'text-red-400'
      : 'text-amber-400';
  return (
    <li className="flex items-start gap-2 py-1">
      <Icon className={`mt-0.5 h-4 w-4 flex-none ${tone}`} />
      <span className="font-mono text-xs leading-relaxed text-white/75">
        <span className="text-white">{check.label}</span>
        {check.detail ? ` — ${check.detail}` : ''}
      </span>
    </li>
  );
}

/**
 * The dropped art with its nine-slice guides drawn over it. This is the visual
 * reference that makes `slice` comprehensible: the admin sees exactly which
 * pixels are pinned as corners and which get stretched.
 */
function SliceGuides({ url, size, slice }) {
  const pct = size ? (slice / size) * 100 : 0;
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-white/15 bg-[repeating-conic-gradient(#1a1a1a_0_25%,#111_0_50%)] bg-[length:16px_16px]">
      <img
        src={url}
        alt="Border artwork"
        className="absolute inset-0 h-full w-full"
      />
      {/* Slice lines. Everything between a pair stretches; the squares at the
          intersections are the pinned corners. */}
      {[pct, 100 - pct].map((p, i) => (
        <div
          key={`v${i}`}
          className="absolute inset-y-0 w-px bg-cyan-400/80"
          style={{ left: `${p}%` }}
        />
      ))}
      {[pct, 100 - pct].map((p, i) => (
        <div
          key={`h${i}`}
          className="absolute inset-x-0 h-px bg-cyan-400/80"
          style={{ top: `${p}%` }}
        />
      ))}
      <div
        className="absolute border border-dashed border-cyan-400/40"
        style={{
          left: `${pct}%`,
          top: `${pct}%`,
          right: `${pct}%`,
          bottom: `${pct}%`,
        }}
      />
      <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
        corner {slice}px
      </span>
      <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white/60">
        centre discarded
      </span>
    </div>
  );
}

/**
 * The frame applied at three aspect ratios. A frame that looks right on the
 * square source can still smear on a tall card, so the stress test is the
 * check the eye does that the pixel checks cannot.
 */
function LivePreview({ border, kind, artUrl }) {
  if (kind === 'avatar') {
    return (
      <div className="flex flex-wrap items-end gap-6">
        {[96, 56, 40].map((size) => (
          <div key={size} className="flex flex-col items-center gap-2">
            <div className="relative" style={{ width: size, height: size }}>
              <div
                className="absolute inset-0 rounded-full bg-gradient-to-br from-brand-pink to-brand-orange"
                style={{ margin: size * 0.1 }}
              />
              {artUrl && (
                <img
                  src={artUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full"
                />
              )}
            </div>
            <span className="font-mono text-[10px] text-white/45">{size}px</span>
          </div>
        ))}
      </div>
    );
  }

  const shells = [
    { label: 'Swipe card', w: 190, h: 320 },
    { label: 'Tall', w: 130, h: 340 },
    { label: 'Wide', w: 300, h: 150 },
  ];

  return (
    <div className="flex flex-wrap items-start gap-5">
      {shells.map((shell) => (
        <div key={shell.label} className="flex flex-col items-center gap-2">
          <div
            style={{
              width: shell.w,
              height: shell.h,
              ...cardBorderWrapStyle(border, 16),
            }}
          >
            <div className="h-full w-full overflow-hidden rounded-[14px] bg-gradient-to-br from-[#2A1830] to-[#120B14]">
              <div className="flex h-full flex-col justify-end p-3">
                <span className="font-display text-sm font-bold text-white">
                  The Tiger&apos;s Milk
                </span>
                <span className="font-mono text-[10px] text-white/50">
                  Cocktail Bar · Open now
                </span>
              </div>
            </div>
          </div>
          <span className="font-mono text-[10px] text-white/45">
            {shell.label}
          </span>
        </div>
      ))}
    </div>
  );
}

function BorderStudioTab() {
  const { showError, showSuccess } = useError();
  const { currentUser } = useAuth();

  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(BLANK);
  const [file, setFile] = useState(null);
  const [decoded, setDecoded] = useState(null); // { image, url }
  const [dragging, setDragging] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    const unsubscribe = listenToBorderCatalog((next) => {
      setCatalog(next);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Object URLs are a leak if the component unmounts mid-edit.
  useEffect(() => {
    return () => {
      if (decoded?.url) URL.revokeObjectURL(decoded.url);
    };
  }, [decoded]);

  const setField = useCallback(
    (key) => (e) =>
      setForm((f) => ({
        ...f,
        [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
      })),
    []
  );

  const handleFile = useCallback(
    async (picked) => {
      if (!picked) return;
      if (picked.type !== 'image/png') {
        showError('Border art must be a PNG with transparency.');
        return;
      }
      try {
        const result = await decodeImageFile(picked);
        setFile(picked);
        setDecoded(result);
        // Pre-fill the slice and the key so the common path is near-zero typing.
        setForm((f) => ({
          ...f,
          canvasSize: result.image.width,
          slice: suggestSlice(result.image),
          key:
            f.key ||
            picked.name
              .replace(/\.png$/i, '')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, ''),
        }));
      } catch (error) {
        showError(error.message || 'Could not read that PNG.');
      }
    },
    [showError]
  );

  const validation = useMemo(() => {
    if (!decoded) return null;
    return validateBorderArt(decoded.image, {
      slice: Number(form.slice),
      kind: form.kind,
      byteLength: file?.size,
    });
  }, [decoded, form.slice, form.kind, file]);

  // Previewed with the local object URL so the frame is visible before upload.
  const previewBorder = useMemo(
    () => formToBorder({ ...form, key: form.key || 'preview' }, decoded?.url),
    [form, decoded]
  );

  const canPublish =
    Boolean(decoded) &&
    Boolean(validation?.ok) &&
    /^[a-z0-9][a-z0-9-]{0,47}$/.test(form.key.trim()) &&
    !publishing;

  const handlePublish = useCallback(async () => {
    if (!canPublish) return;
    setPublishing(true);
    try {
      const slug = form.key.trim();
      const artUrl = await uploadBorderArt(file, slug);
      const border = formToBorder(form, artUrl);
      if (!border) throw new Error('That border spec is not renderable.');

      // Read-modify-write of the whole list: replace an entry with the same
      // key, otherwise append.
      const next = catalog.some((b) => b.key === border.key)
        ? catalog.map((b) => (b.key === border.key ? border : b))
        : [...catalog, border];

      await publishBorderCatalog(next, currentUser?.email);
      showSuccess(`"${border.name}" is live — both apps pick it up on next launch.`);
      if (decoded?.url) URL.revokeObjectURL(decoded.url);
      setForm(BLANK);
      setFile(null);
      setDecoded(null);
    } catch (error) {
      showError(error.message || 'Could not publish that border.');
    } finally {
      setPublishing(false);
    }
  }, [canPublish, catalog, currentUser, decoded, file, form, showError, showSuccess]);

  const toggleRetired = useCallback(
    async (key) => {
      try {
        await publishBorderCatalog(
          catalog.map((b) =>
            b.key === key ? { ...b, retired: !b.retired } : b
          ),
          currentUser?.email
        );
      } catch (error) {
        showError('Could not update that border.');
      }
    },
    [catalog, currentUser, showError]
  );

  return (
    <div className="flex flex-col gap-6">
      <div className={PANEL}>
        <h3 className="font-display text-lg font-bold text-white">
          Border Studio
        </h3>
        <p className="mt-1 font-mono text-xs text-white/55">
          Drop frame art, check it, publish it. Art uploads to Cloudinary and
          the entry lands in borderCatalog/current — no app release needed.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-6 max-lg:grid-cols-1">
          {/* ── Left: drop zone, guides, checks ── */}
          <div className="flex flex-col gap-4">
            <div
              data-testid="border-dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInput.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 transition ${
                dragging
                  ? 'border-brand-orange bg-white/[0.06]'
                  : 'border-white/20 bg-white/[0.02] hover:border-white/40'
              }`}
            >
              <ArrowUpTrayIcon className="h-6 w-6 text-white/50" />
              <span className="font-mono text-sm text-white/70">
                {file ? file.name : 'Drop a PNG, or click to pick one'}
              </span>
              <span className="font-mono text-[11px] text-white/40">
                Square canvas, transparent centre, art bleeding to the edge
              </span>
              <input
                ref={fileInput}
                type="file"
                accept="image/png"
                className="hidden"
                data-testid="border-file-input"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>

            {decoded && form.kind === 'card' && (
              <>
                <SliceGuides
                  url={decoded.url}
                  size={decoded.image.width}
                  slice={Number(form.slice)}
                />
                <div className="flex flex-col gap-1">
                  <BrandLabel>
                    Corner slice: {form.slice}px of {decoded.image.width}px
                  </BrandLabel>
                  <input
                    type="range"
                    min={4}
                    max={Math.floor(decoded.image.width * 0.49)}
                    value={form.slice}
                    onChange={setField('slice')}
                    data-testid="slice-slider"
                    className="w-full accent-[#F37110]"
                  />
                  <span className="font-mono text-[11px] text-white/45">
                    Drag until the cyan lines sit just inside your corner
                    ornament — everything between them stretches.
                  </span>
                </div>
              </>
            )}

            {validation && (
              <div className={WELL} data-testid="border-checks">
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase tracking-widest text-white/60">
                    Checks
                  </span>
                  <span
                    className={`font-mono text-xs ${validation.ok ? 'text-emerald-400' : 'text-red-400'}`}
                  >
                    {validation.ok
                      ? 'ready to publish'
                      : `${validation.errors} blocking`}
                  </span>
                </div>
                <ul>
                  {validation.checks.map((c) => (
                    <CheckRow key={c.id} check={c} />
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* ── Right: metadata + live preview ── */}
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <BrandLabel>Key (permanent)</BrandLabel>
                <BrandInput
                  value={form.key}
                  onChange={setField('key')}
                  placeholder="art-baroque"
                  data-testid="border-key"
                />
              </div>
              <div className="flex flex-col gap-1">
                <BrandLabel>Name</BrandLabel>
                <BrandInput
                  value={form.name}
                  onChange={setField('name')}
                  placeholder="Baroque"
                />
              </div>
              <div className="col-span-2 flex flex-col gap-1">
                <BrandLabel>Description</BrandLabel>
                <BrandInput
                  value={form.description}
                  onChange={setField('description')}
                  placeholder="Hand-drawn gilded frame"
                />
              </div>
              <div className="flex flex-col gap-1">
                <BrandLabel>Applies to</BrandLabel>
                <BrandSelect
                  value={form.kind}
                  onChange={setField('kind')}
                  data-testid="border-kind"
                >
                  <option value="card">Venue card</option>
                  <option value="avatar">Profile picture</option>
                </BrandSelect>
              </div>
              <div className="flex flex-col gap-1">
                <BrandLabel>Minimum tier</BrandLabel>
                <BrandSelect value={form.minTier} onChange={setField('minTier')}>
                  <option value="starter">Starter</option>
                  <option value="pro">Pro</option>
                  <option value="enterprise">Enterprise</option>
                </BrandSelect>
              </div>
              <div className="flex flex-col gap-1">
                <BrandLabel>Frame thickness (dp)</BrandLabel>
                <BrandInput
                  type="number"
                  min={8}
                  max={40}
                  value={form.artWidth}
                  onChange={setField('artWidth')}
                />
              </div>
              <div className="flex flex-col gap-1">
                <BrandLabel>Fallback ring colour</BrandLabel>
                <input
                  type="color"
                  value={form.ringColor}
                  onChange={setField('ringColor')}
                  className="h-10 w-full rounded-lg border border-white/15 bg-transparent"
                />
              </div>
              <div className="col-span-2 flex items-center gap-3">
                <label className="flex items-center gap-2 font-mono text-xs text-white/70">
                  <input
                    type="checkbox"
                    checked={form.glowOn}
                    onChange={setField('glowOn')}
                    className="accent-[#F37110]"
                  />
                  Glow
                </label>
                {form.glowOn && (
                  <>
                    <input
                      type="color"
                      value={form.glowColor}
                      onChange={setField('glowColor')}
                      className="h-8 w-14 rounded border border-white/15 bg-transparent"
                    />
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={form.glowOpacity}
                      onChange={setField('glowOpacity')}
                      className="flex-1 accent-[#F37110]"
                    />
                    <span className="font-mono text-[11px] text-white/45">
                      {Math.round(form.glowOpacity * 100)}%
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className={WELL}>
              <span className="mb-3 block font-mono text-xs font-bold uppercase tracking-widest text-white/60">
                Live preview
              </span>
              <LivePreview
                border={previewBorder}
                kind={form.kind}
                artUrl={decoded?.url}
              />
            </div>

            <button
              type="button"
              className={brandButton('primary', 'md')}
              disabled={!canPublish}
              onClick={handlePublish}
              data-testid="border-publish"
            >
              {publishing ? <BrandSpinner /> : 'Publish to both apps'}
            </button>
            {decoded && !validation?.ok && (
              <span className="font-mono text-[11px] text-red-400">
                Fix the blocking checks before publishing.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Published catalog ── */}
      <div className={PANEL}>
        <h3 className="font-display text-lg font-bold text-white">
          Published borders
        </h3>
        {loading ? (
          <BrandSpinner className="mt-4" />
        ) : (
          <div className="mt-4 grid grid-cols-4 gap-3 max-lg:grid-cols-2">
            {catalog.map((border) => (
              <div
                key={border.key}
                className={`flex flex-col items-center gap-2 rounded-lg border px-3 py-4 ${
                  border.retired
                    ? 'border-white/10 bg-white/[0.02] opacity-50'
                    : 'border-white/15 bg-white/[0.04]'
                }`}
                data-testid={`catalog-${border.key}`}
              >
                <span
                  className="h-10 w-16 bg-black/40"
                  style={cardBorderSwatchStyle(border)}
                />
                <span className="font-mono text-xs font-bold text-white">
                  {border.name}
                </span>
                <span className="font-mono text-[10px] text-white/45">
                  {border.key} · {border.minTier}
                  {border.kind === 'avatar' ? ' · avatar' : ''}
                </span>
                {/* Retiring hides a border from the pickers but keeps it
                    rendering for venues that already chose it — deleting the
                    entry would silently downgrade them to the plain card. */}
                <button
                  type="button"
                  className="mt-1 flex items-center gap-1 font-mono text-[10px] text-white/50 hover:text-white"
                  onClick={() => toggleRetired(border.key)}
                >
                  {border.retired ? (
                    <>
                      <EyeIcon className="h-3 w-3" /> Restore
                    </>
                  ) : (
                    <>
                      <EyeSlashIcon className="h-3 w-3" /> Retire
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default BorderStudioTab;
