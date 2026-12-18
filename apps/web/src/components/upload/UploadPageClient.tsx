"use client";

import { useState, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { uploadModelFile, uploadThumbnail, uploadModelImage } from "@/lib/storage";
import { createModel, SOURCE_LICENSES, type SourceLicense } from "@/lib/models";
import { useDropzone } from "react-dropzone";
import {
  Upload, CheckCircle, AlertCircle, FileBox,
  Tag, X, Info,
  Layers, Globe, Lock, RotateCcw, ImagePlus, Trash2,
} from "lucide-react";
import { ModelViewer } from "@/components/viewer/ModelViewer";
import { cn } from "@/lib/utils";
import { useTranslations, useLocale } from "next-intl";

/* ── Types ── */
interface ModelMeta {
  title: string; titleEn: string; description: string; descriptionEn: string;
  category: number | ""; tags: string;
  license: "standard" | "multi_print" | "open";
  basePrice: string; isFree: boolean;
  weightGrams: string; dimensionX: string; dimensionY: string; dimensionZ: string;
  sourceType: "original" | "licensed" | "remix" | ""; sourceUrl: string; sourceLicense: SourceLicense | "";
  rightsAccepted: boolean;
}
interface Rotation { x: number; y: number; z: number }

const HALF_PI = Math.PI / 2;
const MAX_PHOTOS = 3;

const CATEGORIES = [
  { id: 1, name_tr: "Ev & Ofis",      name_en: "Home & Office"   },
  { id: 2, name_tr: "Aksesuar",       name_en: "Accessories"     },
  { id: 3, name_tr: "Teknoloji",      name_en: "Technology"      },
  { id: 4, name_tr: "Sanat & Dekor",  name_en: "Art & Decor"     },
  { id: 5, name_tr: "Bahçe",          name_en: "Garden"          },
  { id: 6, name_tr: "Oyuncak & Oyun", name_en: "Toys & Games"    },
  { id: 7, name_tr: "Araç & Gereç",   name_en: "Tools & Hardware"},
  { id: 8, name_tr: "Takı & Aksesuar",name_en: "Jewelry"         },
];
const LICENSE_META = [
  { value: "standard",    icon: Lock   },
  { value: "multi_print", icon: Layers },
  { value: "open",        icon: Globe  },
] as const;
const ACCEPTED_FORMATS = {
  "model/stl": [".stl"], "text/plain": [".stl", ".obj"],
  "application/octet-stream": [".stl", ".obj", ".3mf"],
  "model/obj": [".obj"],
  "application/vnd.ms-package.3dmanufacturing": [".3mf"],
};
const MAX_SIZE_MB = 50;

export function UploadPageClient() {
  const t      = useTranslations("upload");
  const locale = useLocale();

  const LICENSES = [
    { ...LICENSE_META[0], label: t("licenseStandard"), desc: t("licenseStandardDesc") },
    { ...LICENSE_META[1], label: t("licenseMulti"),     desc: t("licenseMultiDesc")    },
    { ...LICENSE_META[2], label: t("licenseOpen"),      desc: t("licenseOpenDesc")     },
  ];

  const [file, setFile]             = useState<File | null>(null);
  const [fileError, setFileError]   = useState("");
  const [uploading, setUploading]   = useState(false);
  const [uploadDone, setUploadDone] = useState(false);
  const [rotation, setRotation]     = useState<Rotation>({ x: 0, y: 0, z: 0 });

  // Fotoğraflar: File + önizleme URL
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([]);

  const thumbnailDataUrlRef = useRef<string | null>(null);

  const [meta, setMeta] = useState<ModelMeta>({
    title: "", titleEn: "", description: "", descriptionEn: "", category: "" as number | "", tags: "",
    license: "standard", basePrice: "", isFree: false,
    weightGrams: "", dimensionX: "", dimensionY: "", dimensionZ: "",
    sourceType: "", sourceUrl: "", sourceLicense: "", rightsAccepted: false,
  });

  /* ── 3D file dropzone ── */
  const onDrop = useCallback((
    accepted: File[],
    rejected: { file: File; errors: readonly { code: string; message: string }[] }[]
  ) => {
    setFileError("");
    thumbnailDataUrlRef.current = null;
    setRotation({ x: 0, y: 0, z: 0 });
    if (rejected.length > 0) {
      const err = rejected[0].errors[0];
      setFileError(err.code === "file-too-large"
        ? t("fileTooBig", { size: MAX_SIZE_MB })
        : t("invalidFormat"));
      return;
    }
    if (accepted[0]) {
      setFile(accepted[0]);
      const name = accepted[0].name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ");
      setMeta((m) => ({ ...m, title: m.title || name }));
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop, accept: ACCEPTED_FORMATS,
    maxSize: MAX_SIZE_MB * 1024 * 1024, multiple: false,
  });

  /* ── Photo picker ── */
  function handlePhotoAdd(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    const remaining = MAX_PHOTOS - photos.length;
    const toAdd = files.slice(0, remaining).map((f) => ({
      file: f,
      preview: URL.createObjectURL(f),
    }));
    setPhotos((p) => [...p, ...toAdd]);
    // input'u sıfırla, aynı dosyayı tekrar seçilebilsin
    e.target.value = "";
  }

  function removePhoto(index: number) {
    setPhotos((p) => {
      URL.revokeObjectURL(p[index].preview);
      return p.filter((_, i) => i !== index);
    });
  }

  /* ── Helpers ── */
  function updateMeta(key: keyof ModelMeta, value: string | boolean | number) {
    setMeta((m) => ({ ...m, [key]: value }));
  }
  // Tek sayfa: eksik zorunlu alanlar (yayınla düğmesi bunlar dolunca açılır)
  const missing: string[] = [
    !file && t("stepFile"),
    (meta.title.trim().length <= 2 || meta.titleEn.trim().length <= 2) && t("titleTr"),
    (!meta.description.trim() || !meta.descriptionEn.trim()) && t("descTr"),
    !meta.category && t("category"),
    !(meta.isFree || parseFloat(meta.basePrice) > 0) && t("priceLabel"),
    !meta.sourceType && t("sourceTitle"),
    meta.sourceType && meta.sourceType !== "original" && (!/^https?:\/\/\S+$/i.test(meta.sourceUrl.trim()) || !meta.sourceLicense) && t("sourceUrl"),
    !meta.rightsAccepted && t("rightsShort"),
  ].filter((x): x is string => typeof x === "string"); // ağırlık isteğe bağlı: sunucu dosyadan hesaplar (014)
  function rotateAxis(axis: "x" | "y" | "z", delta: number) {
    setRotation((r) => ({ ...r, [axis]: r[axis] + delta }));
    thumbnailDataUrlRef.current = null;
  }
  function resetRotation() {
    setRotation({ x: 0, y: 0, z: 0 });
    thumbnailDataUrlRef.current = null;
  }
  function formatRad(rad: number) {
    return `${Math.round((rad * 180) / Math.PI) % 360}°`;
  }
  const handleThumbnail = useCallback((dataUrl: string) => {
    thumbnailDataUrlRef.current = dataUrl;
  }, []);

  /* ── Publish ── */
  async function handlePublish() {
    if (!file) return;
    setUploading(true);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { window.location.href = `/${locale}/auth/login?redirect=/${locale}/upload`; return; }

      const modelId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const { path, format } = await uploadModelFile(file, user.id, modelId);
      const fileSizeMb = parseFloat((file.size / 1024 / 1024).toFixed(2));

      // Thumbnail
      let thumbnailUrl: string | undefined;
      if (thumbnailDataUrlRef.current) {
        try {
          const res = await fetch(thumbnailDataUrlRef.current);
          const blob = await res.blob();
          thumbnailUrl = await uploadThumbnail(blob, user.id, modelId);
        } catch (e) { console.warn("Thumbnail upload failed:", e); }
      }

      // Model kaydı oluştur
      const tags = meta.tags ? meta.tags.split(",").map((t) => t.trim()).filter(Boolean) : [];
      const model = await createModel({
        designer_id:  user.id,
        title:        meta.title,
        title_en:     meta.titleEn,
        description:  meta.description,
        description_en: meta.descriptionEn,
        ...(meta.category !== "" ? { category_id: meta.category } : {}),
        tags,
        file_url:     path,
        file_format:  format,
        file_size_mb: fileSizeMb,
        license:      meta.license,
        base_price:   meta.isFree ? 0 : parseFloat(meta.basePrice) || 0,
        is_free:      meta.isFree,
        weight_grams: meta.weightGrams ? parseInt(meta.weightGrams)  : null,
        dimension_x:  meta.dimensionX  ? parseFloat(meta.dimensionX) : null,
        dimension_y:  meta.dimensionY  ? parseFloat(meta.dimensionY) : null,
        dimension_z:  meta.dimensionZ  ? parseFloat(meta.dimensionZ) : null,
        rotation_x:   rotation.x,
        rotation_y:   rotation.y,
        rotation_z:   rotation.z,
        source_type:  meta.sourceType as "original" | "licensed" | "remix",
        source_url:   meta.sourceType === "original" ? null : meta.sourceUrl.trim(),
        source_license: meta.sourceType === "original" ? null : (meta.sourceLicense || null),
        rights_declared_at: new Date().toISOString(), // sunucu kendi saatiyle değiştirir (019)
        ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
      });

      // Geometri (ölçü, hacim, ağırlık tahmini) sunucuda dosyadan hesaplanır; başarısız olsa da yükleme tamamlanır
      // (admin sonradan yeniden hesaplatabilir).
      if (model?.id) {
        await fetch("/api/models/geometry", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ modelId: model.id }),
        }).catch((e) => console.warn("Geometry compute failed:", e));
      }

      // Fotoğrafları yükle ve model_images tablosuna kaydet
      if (photos.length > 0 && model?.id) {
        await Promise.allSettled(
          photos.map(async ({ file: photoFile }, i) => {
            try {
              const url = await uploadModelImage(photoFile, user.id, model.id, i);
              await supabase.from("model_images").insert({
                model_id:    model.id,
                url,
                order_index: i,
              });
            } catch (e) { console.warn(`Photo ${i} upload failed:`, e); }
          })
        );
      }

      setUploadDone(true);
    } catch (err) {
      console.error(err);
      alert(t("uploadFailed"));
    } finally {
      setUploading(false);
    }
  }

  const fileSizeMB = file ? (file.size / 1024 / 1024).toFixed(1) : null;

  /* ── Success ── */
  if (uploadDone) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-full bg-[rgba(16,185,129,0.1)] flex items-center justify-center mx-auto mb-5">
            <CheckCircle size={32} className="text-[#10B981]" />
          </div>
          <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">{t("uploadSuccess")}</h2>
          <p className="text-sm text-[var(--text-secondary)] mb-6">
            {t.rich("uploadSuccessDesc", { title: meta.title, b: (chunks) => <strong>{chunks}</strong> })}
          </p>
          <div className="flex gap-3 justify-center">
            <a href={`/${locale}/dashboard`} className="px-5 py-2.5 rounded-xl border border-[var(--border)] text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors">
              {t("goToDashboard")}
            </a>
            <button
              onClick={() => {
                setUploadDone(false); setFile(null);
                setRotation({ x:0,y:0,z:0 }); setPhotos([]);
                thumbnailDataUrlRef.current = null;
                setMeta({ title:"",titleEn:"",description:"",descriptionEn:"",category:"" as number|"",tags:"",license:"standard",basePrice:"",isFree:false,weightGrams:"",dimensionX:"",dimensionY:"",dimensionZ:"",sourceType:"",sourceUrl:"",sourceLicense:"",rightsAccepted:false });
              }}
              className="px-5 py-2.5 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] transition-colors"
            >
              {t("uploadAnother")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-[var(--text-primary)]">{t("pageTitle")}</h1>
        <p className="text-sm text-[var(--text-tertiary)] mt-1">{t("pageSubtitle")}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">
        {/* LEFT: viewer + rotation + photos (geniş ekranda sabit) */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-20">
          <div className="h-80 lg:h-[420px] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
            <ModelViewer file={file ?? undefined} toolbar rotation={rotation} onThumbnail={handleThumbnail} />
          </div>

          {/* Rotation controls */}
          {file && (
            <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">{t("viewAngle")}</div>
                <button onClick={resetRotation} className="flex items-center gap-1 text-xs text-[var(--text-tertiary)] hover:text-[#FF6B35] transition-colors">
                  <RotateCcw size={11} /> {t("reset")}
                </button>
              </div>
              <div className="flex flex-col gap-2.5">
                {(["x", "y", "z"] as const).map((axis) => (
                  <div key={axis} className="flex items-center gap-3">
                    <span className="text-xs font-medium text-[var(--text-tertiary)] w-4 uppercase">{axis}</span>
                    <div className="flex gap-1.5 flex-1">
                      {[-1, 1].map((dir) => (
                        <button key={dir} onClick={() => rotateAxis(axis, dir * HALF_PI)}
                          className="flex-1 h-8 rounded-lg border border-[var(--border)] text-xs text-[var(--text-secondary)] hover:border-[#FF6B35] hover:text-[#FF6B35] hover:bg-[rgba(255,107,53,0.05)] transition-all">
                          {dir === -1 ? "−90°" : "+90°"}
                        </button>
                      ))}
                    </div>
                    <span className="text-xs text-[var(--text-tertiary)] w-8 text-right tabular-nums">{formatRad(rotation[axis])}</span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[var(--text-tertiary)] mt-3 leading-relaxed">
                {t("rotateHint")}
              </p>
            </div>
          )}

          {/* Photo upload */}
          {file && (
            <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  {t("modelPhotos")}
                </div>
                <span className="text-xs text-[var(--text-tertiary)]">{photos.length}/{MAX_PHOTOS}</span>
              </div>

              <div className="flex gap-2 flex-wrap">
                {/* Mevcut fotoğraflar */}
                {photos.map((p, i) => (
                  <div key={i} className="relative w-24 h-24 rounded-xl overflow-hidden border border-[var(--border)] group">
                    <img src={p.preview} alt="" className="w-full h-full object-cover" />
                    <button
                      onClick={() => removePhoto(i)}
                      className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 size={16} className="text-white" />
                    </button>
                  </div>
                ))}

                {/* Ekle butonu */}
                {photos.length < MAX_PHOTOS && (
                  <label className="w-24 h-24 rounded-xl border-2 border-dashed border-[var(--border)] flex flex-col items-center justify-center gap-1.5 cursor-pointer hover:border-[#FF6B35] hover:bg-[rgba(255,107,53,0.04)] transition-all">
                    <ImagePlus size={20} className="text-[var(--text-tertiary)]" />
                    <span className="text-[10px] text-[var(--text-tertiary)]">{t("addPhoto")}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      onChange={handlePhotoAdd}
                    />
                  </label>
                )}
              </div>

              <p className="text-[11px] text-[var(--text-tertiary)] mt-3">
                {t("photoHint")}
              </p>
            </div>
          )}

          {/* File info */}
          {file && (
            <div className="flex items-center gap-3 bg-[var(--bg-secondary)] border border-[var(--border)] rounded-xl px-4 py-3">
              <FileBox size={18} className="text-[#FF6B35] shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)] truncate">{file.name}</div>
                <div className="text-xs text-[var(--text-tertiary)]">{fileSizeMB} MB · {file.name.split(".").pop()?.toUpperCase()}</div>
              </div>
              <button
                onClick={() => { setFile(null); thumbnailDataUrlRef.current = null; setRotation({ x:0,y:0,z:0 }); }}
                className="text-[var(--text-tertiary)] hover:text-red-400 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>

        {/* RIGHT: tek sayfa form (adımsız) */}
        <div className="flex flex-col gap-10">

          <section className="flex flex-col gap-4">
            <SectionHead n="01" title={t("stepFile")} sub={t("selectFileSub", { size: MAX_SIZE_MB })} />
              <div
                {...getRootProps()}
                className={cn("border-2 border-dashed rounded-2xl p-8 flex flex-col items-center text-center cursor-pointer transition-all",
                  isDragActive ? "border-[#FF6B35] bg-[rgba(255,107,53,0.05)]"
                    : file ? "border-[#10B981] bg-[rgba(16,185,129,0.04)]"
                    : "border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)]"
                )}
              >
                <input {...getInputProps()} />
                <div className={cn("w-14 h-14 rounded-2xl flex items-center justify-center mb-4",
                  file ? "bg-[rgba(16,185,129,0.1)] text-[#10B981]" : "bg-[rgba(255,107,53,0.08)] text-[#FF6B35]"
                )}>
                  {file ? <CheckCircle size={28} /> : <Upload size={28} />}
                </div>
                {file ? (
                  <><p className="font-medium text-sm text-[var(--text-primary)] mb-1">{file.name}</p>
                  <p className="text-xs text-[var(--text-tertiary)]">{fileSizeMB} MB — {t("changeFile")}</p></>
                ) : isDragActive ? (
                  <p className="font-medium text-sm text-[#FF6B35]">{t("dropHere")}</p>
                ) : (
                  <><p className="font-medium text-sm text-[var(--text-primary)] mb-1">{t("dragOrClick")}</p>
                  <p className="text-xs text-[var(--text-tertiary)]">{t("fileHintFormats", { size: MAX_SIZE_MB })}</p></>
                )}
              </div>
              {fileError && (
                <div className="flex items-center gap-2 text-sm text-red-500 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3">
                  <AlertCircle size={15} /> {fileError}
                </div>
              )}
              <div className="bg-[rgba(255,107,53,0.04)] border border-[rgba(255,107,53,0.15)] rounded-xl px-4 py-3 flex gap-2 text-xs text-[var(--text-secondary)]">
                <Info size={14} className="text-[#FF6B35] shrink-0 mt-0.5" />
                <span>{t("fileStepHint")}</span>
              </div>
          </section>

          <section className="flex flex-col gap-4">
            <SectionHead n="02" title={t("modelDetailsTitle")} />
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-[var(--text-tertiary)] block mb-1.5">{t("titleTr")} *</label>
                  <input type="text" placeholder="örn: Araç Organizeri Pro" value={meta.title}
                    onChange={(e) => updateMeta("title", e.target.value)} maxLength={80}
                    className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
                  <div className="text-right text-[10px] text-[var(--text-tertiary)] mt-1">{meta.title.length}/80</div>
                </div>
                <div>
                  <label className="text-xs text-[var(--text-tertiary)] block mb-1.5">{t("titleEn")} *</label>
                  <input type="text" placeholder="e.g: Car Organizer Pro" value={meta.titleEn}
                    onChange={(e) => updateMeta("titleEn", e.target.value)} maxLength={80}
                    className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
                  <div className="text-right text-[10px] text-[var(--text-tertiary)] mt-1">{meta.titleEn.length}/80</div>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-[var(--text-tertiary)] block mb-1.5">{t("descTr")} *</label>
                  <textarea placeholder="Modelinizi tanımlayın…" value={meta.description}
                    onChange={(e) => updateMeta("description", e.target.value)} rows={4} maxLength={1000}
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)] resize-none" />
                  <div className="text-right text-[10px] text-[var(--text-tertiary)] mt-1">{meta.description.length}/1000</div>
                </div>
                <div>
                  <label className="text-xs text-[var(--text-tertiary)] block mb-1.5">{t("descEn")} *</label>
                  <textarea placeholder="Describe your model…" value={meta.descriptionEn}
                    onChange={(e) => updateMeta("descriptionEn", e.target.value)} rows={4} maxLength={1000}
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)] resize-none" />
                  <div className="text-right text-[10px] text-[var(--text-tertiary)] mt-1">{meta.descriptionEn.length}/1000</div>
                </div>
              </div>
              <div>
                <label className="text-xs text-[var(--text-tertiary)] block mb-1.5">{t("category")} *</label>
                <select value={meta.category} onChange={(e) => updateMeta("category", e.target.value ? Number(e.target.value) : "")}
                  className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors cursor-pointer">
                  <option value="">{t("selectCategory")}</option>
                  {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{locale === "en" ? c.name_en : c.name_tr}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--text-tertiary)] block mb-1.5 flex items-center gap-1">
                  <Tag size={11} /> {t("tags")}
                </label>
                <input type="text" placeholder={t("tagsPlaceholder")} value={meta.tags}
                  onChange={(e) => updateMeta("tags", e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
              </div>
              <div>
                <label className="text-xs text-[var(--text-tertiary)] block mb-1.5">
                  {t("estimatedWeight")} <span className="font-normal">{t("optional")}</span>
                </label>
                <input type="number" placeholder="örn: 45" min="1" value={meta.weightGrams}
                  onChange={(e) => updateMeta("weightGrams", e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
                <p className="text-xs text-[var(--text-tertiary)] mt-1">{t("weightHint")}</p>
              </div>
              <div>
                <label className="text-xs text-[var(--text-tertiary)] block mb-1.5">
                  {t("dimensions")} <span className="font-normal">{t("optional")}</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { key: "dimensionX", placeholder: locale === "en" ? "X (width)"  : "X (en)" },
                    { key: "dimensionY", placeholder: locale === "en" ? "Y (length)" : "Y (boy)" },
                    { key: "dimensionZ", placeholder: locale === "en" ? "Z (height)" : "Z (yükseklik)" },
                  ] as const).map((d) => (
                    <input key={d.key} type="number" placeholder={d.placeholder} min="0"
                      value={meta[d.key]} onChange={(e) => updateMeta(d.key, e.target.value)}
                      className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
                  ))}
                </div>
              </div>
          </section>

          <section className="flex flex-col gap-5">
            <SectionHead n="03" title={t("licensePricingTitle")} />
              <div>
                <label className="text-xs text-[var(--text-tertiary)] block mb-2">{t("licenseType")}</label>
                <div className="flex flex-col gap-2">
                  {LICENSES.map((lic) => {
                    const Icon = lic.icon;
                    return (
                      <button key={lic.value} onClick={() => updateMeta("license", lic.value)}
                        className={cn("flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all",
                          meta.license === lic.value ? "border-[#FF6B35] bg-[rgba(255,107,53,0.06)]" : "border-[var(--border)] hover:border-[var(--border-strong)]"
                        )}>
                        <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                          meta.license === lic.value ? "bg-[rgba(255,107,53,0.12)] text-[#FF6B35]" : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
                        )}>
                          <Icon size={15} />
                        </div>
                        <div>
                          <div className="text-sm font-medium text-[var(--text-primary)]">{lic.label}</div>
                          <div className="text-xs text-[var(--text-tertiary)]">{lic.desc}</div>
                        </div>
                        {meta.license === lic.value && <CheckCircle size={16} className="text-[#FF6B35] ml-auto" />}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="text-xs text-[var(--text-tertiary)] block mb-2">{t("priceLabel")}</label>
                <label className="flex items-center gap-2.5 mb-3 cursor-pointer">
                  <input type="checkbox" checked={meta.isFree}
                    onChange={(e) => updateMeta("isFree", e.target.checked)} className="w-4 h-4 accent-[#FF6B35]" />
                  <span className="text-sm text-[var(--text-primary)]">{t("publishFree")}</span>
                </label>
                {!meta.isFree && (
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[var(--text-tertiary)] font-medium">₺</span>
                    <input type="number" placeholder="0" min="0" step="1" value={meta.basePrice}
                      onChange={(e) => updateMeta("basePrice", e.target.value)}
                      className="w-full h-10 pl-7 pr-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors" />
                  </div>
                )}
              </div>
              {!meta.isFree && parseFloat(meta.basePrice) > 0 && (
                <div className="bg-[rgba(16,185,129,0.06)] border border-[rgba(16,185,129,0.2)] rounded-xl p-4">
                  <div className="text-xs font-semibold text-[#10B981] mb-2">{t("earningEstimate")}</div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-[var(--text-secondary)]">{t("modelPriceRow")}</span>
                    <span>₺ {parseFloat(meta.basePrice).toFixed(0)}</span>
                  </div>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-[var(--text-secondary)]">{t("platformFee")}</span>
                    <span className="text-red-400">- ₺ {(parseFloat(meta.basePrice) * 0.1).toFixed(0)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-semibold border-t border-[rgba(16,185,129,0.2)] pt-2 mt-2">
                    <span>{t("yourEarning")}</span>
                    <span className="text-[#10B981]">₺ {(parseFloat(meta.basePrice) * 0.9).toFixed(0)}</span>
                  </div>
                </div>
              )}
          </section>

          <section className="flex flex-col gap-4">
            <SectionHead n="04" title={t("sourceTitle")} sub={t("sourceSub")} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(["original", "licensed", "remix"] as const).map((st) => (
                <button key={st} type="button" onClick={() => updateMeta("sourceType", st)}
                  className={cn("p-3 rounded-xl border text-left transition-all",
                    meta.sourceType === st ? "border-[#FF6B35] bg-[rgba(255,107,53,0.06)]" : "border-[var(--border)] hover:border-[var(--border-strong)]"
                  )}>
                  <div className="text-sm font-medium text-[var(--text-primary)]">{t(`source.${st}`)}</div>
                  <div className="text-xs text-[var(--text-tertiary)] mt-0.5">{t(`source.${st}Desc`)}</div>
                </button>
              ))}
            </div>
            {meta.sourceType && meta.sourceType !== "original" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("sourceUrl")}</label>
                  <input type="url" inputMode="url" placeholder="https://" value={meta.sourceUrl} maxLength={500}
                    onChange={(e) => updateMeta("sourceUrl", e.target.value)}
                    className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors" />
                </div>
                <div>
                  <label className="text-xs text-[var(--text-tertiary)] block mb-1">{t("sourceLicense")}</label>
                  <select value={meta.sourceLicense} onChange={(e) => updateMeta("sourceLicense", e.target.value)}
                    className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors">
                    <option value="">—</option>
                    {SOURCE_LICENSES.map((l) => <option key={l} value={l}>{t(`sourceLicenses.${l}`)}</option>)}
                  </select>
                </div>
                <p className="sm:col-span-2 text-xs text-[var(--text-tertiary)]">{t("sourceNcNote")}</p>
              </div>
            )}
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" checked={meta.rightsAccepted}
                onChange={(e) => updateMeta("rightsAccepted", e.target.checked)} className="w-4 h-4 mt-0.5 accent-[#FF6B35] shrink-0" />
              <span className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {t.rich("rightsDeclaration", {
                  link: (chunks) => (
                    <a href={`/${locale}/legal/prohibited`} target="_blank" rel="noopener noreferrer"
                      className="text-[#FF6B35] underline underline-offset-2">{chunks}</a>
                  ),
                })}
              </span>
            </label>
          </section>

          <section className="flex flex-col gap-4 pt-6 border-t border-[var(--border)]">
            <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 flex gap-2 text-xs text-amber-700 dark:text-amber-400">
              <Info size={14} className="shrink-0 mt-0.5" />
              <span>{t("reviewNotice")}</span>
            </div>
            {missing.length > 0 && (
              <p className="text-xs text-[var(--text-tertiary)]">
                {t("missingFields", { fields: missing.join(", ") })}
              </p>
            )}
            <button onClick={handlePublish} disabled={uploading || missing.length > 0}
              className="w-full h-12 rounded-xl bg-[#FF6B35] text-white text-sm font-semibold hover:bg-[#e85e2a] disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2">
              {uploading ? (
                <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> {t("publishing")}</>
              ) : (
                <><Upload size={16} /> {t("publish")}</>
              )}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

/** Bölüm başlığı: mono numara + başlık (sitenin görsel dili) */
function SectionHead({ n, title, sub }: { n: string; title: string; sub?: string }) {
  return (
    <div>
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#FF6B35] mb-1">{n}</div>
      <h2 className="font-semibold tracking-tight text-[var(--text-primary)]">{title}</h2>
      {sub && <p className="text-sm text-[var(--text-tertiary)] mt-0.5">{sub}</p>}
    </div>
  );
}
