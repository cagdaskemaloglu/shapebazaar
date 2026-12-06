"use client";

import { useState, useCallback, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { uploadModelFile, uploadThumbnail, uploadModelImage } from "@/lib/storage";
import { createModel } from "@/lib/models";
import { useDropzone } from "react-dropzone";
import {
  Upload, CheckCircle, AlertCircle, FileBox,
  Tag, ChevronRight, X, Info,
  Layers, Globe, Lock, RotateCcw, ImagePlus, Trash2,
} from "lucide-react";
import { ModelViewer } from "@/components/viewer/ModelViewer";
import { cn } from "@/lib/utils";
import { useTranslations, useLocale } from "next-intl";

/* ── Types ── */
type Step = "file" | "details" | "pricing" | "review";
interface ModelMeta {
  title: string; titleEn: string; description: string; descriptionEn: string;
  category: number | ""; tags: string;
  license: "standard" | "multi_print" | "open";
  basePrice: string; isFree: boolean;
  weightGrams: string; dimensionX: string; dimensionY: string; dimensionZ: string;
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
const STEP_IDS: Step[] = ["file", "details", "pricing", "review"];

export function UploadPageClient() {
  const t      = useTranslations("upload");
  const locale = useLocale();

  const STEPS = [
    { id: "file"    as Step, label: t("stepFile")    },
    { id: "details" as Step, label: t("stepDetails") },
    { id: "pricing" as Step, label: t("stepPricing") },
    { id: "review"  as Step, label: t("stepReview")  },
  ];
  const LICENSES = [
    { ...LICENSE_META[0], label: t("licenseStandard"), desc: t("licenseStandardDesc") },
    { ...LICENSE_META[1], label: t("licenseMulti"),     desc: t("licenseMultiDesc")    },
    { ...LICENSE_META[2], label: t("licenseOpen"),      desc: t("licenseOpenDesc")     },
  ];

  const [step, setStep]             = useState<Step>("file");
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
  function canAdvance() {
    if (step === "file")    return !!file;
    if (step === "details") return meta.title.trim().length > 2 && meta.titleEn.trim().length > 2
      && meta.description.trim().length > 0 && meta.descriptionEn.trim().length > 0
      && !!meta.category && meta.weightGrams.trim().length > 0;
    if (step === "pricing") return meta.isFree || parseFloat(meta.basePrice) > 0;
    return true;
  }
  function nextStep() {
    const order: Step[] = ["file", "details", "pricing", "review"];
    const idx = order.indexOf(step);
    if (idx < order.length - 1) setStep(order[idx + 1]);
  }
  function prevStep() {
    const order: Step[] = ["file", "details", "pricing", "review"];
    const idx = order.indexOf(step);
    if (idx > 0) setStep(order[idx - 1]);
  }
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
  // 3D dosyadan ölçüler (mm varsayılır) → boş boyut alanlarını otomatik doldur; tasarımcı değiştirebilir.
  // Ölçü, tabla/süre tahmini (Faz 10.3) için kullanılır. Alan doluysa (elle girildiyse) dokunma.
  const handleMeasured = useCallback((size: { x: number; y: number; z: number }) => {
    const fmt = (n: number) => String(Math.round(n * 10) / 10);
    setMeta((m) => ({
      ...m,
      dimensionX: m.dimensionX || fmt(size.x),
      dimensionY: m.dimensionY || fmt(size.y),
      dimensionZ: m.dimensionZ || fmt(size.z),
    }));
  }, []);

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
        ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
      });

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

  const stepIdx    = STEPS.findIndex((s) => s.id === step);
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
                setUploadDone(false); setFile(null); setStep("file");
                setRotation({ x:0,y:0,z:0 }); setPhotos([]);
                thumbnailDataUrlRef.current = null;
                setMeta({ title:"",titleEn:"",description:"",descriptionEn:"",category:"" as number|"",tags:"",license:"standard",basePrice:"",isFree:false,weightGrams:"",dimensionX:"",dimensionY:"",dimensionZ:"" });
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

      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-8">
        {STEPS.map((s, i) => (
          <div key={s.id} className="flex items-center gap-2">
            <button
              onClick={() => i < stepIdx && setStep(s.id)}
              className={cn("flex items-center gap-2 text-sm transition-all",
                s.id === step ? "text-[var(--text-primary)] font-medium"
                  : i < stepIdx ? "text-[#FF6B35] cursor-pointer hover:underline"
                  : "text-[var(--text-tertiary)] cursor-default"
              )}
            >
              <div className={cn("w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 transition-all",
                s.id === step ? "bg-[#FF6B35] text-white"
                  : i < stepIdx ? "bg-[rgba(16,185,129,0.15)] text-[#10B981]"
                  : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
              )}>
                {i < stepIdx ? "✓" : i + 1}
              </div>
              <span className="hidden sm:inline">{s.label}</span>
            </button>
            {i < STEPS.length - 1 && <ChevronRight size={14} className="text-[var(--text-tertiary)] shrink-0" />}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* LEFT: viewer + rotation + photos */}
        <div className="flex flex-col gap-4">
          <div className="h-80 lg:h-[420px] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
            <ModelViewer file={file ?? undefined} toolbar rotation={rotation} onThumbnail={handleThumbnail} onMeasured={handleMeasured} />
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

        {/* RIGHT: steps */}
        <div className="flex flex-col gap-6">

          {/* STEP: FILE */}
          {step === "file" && (
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="font-medium text-[var(--text-primary)] mb-1">{t("selectFile")}</h2>
                <p className="text-sm text-[var(--text-tertiary)]">{t("selectFileSub", { size: MAX_SIZE_MB })}</p>
              </div>
              <div
                {...getRootProps()}
                className={cn("border-2 border-dashed rounded-2xl p-10 flex flex-col items-center text-center cursor-pointer transition-all",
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
            </div>
          )}

          {/* STEP: DETAILS */}
          {step === "details" && (
            <div className="flex flex-col gap-4">
              <h2 className="font-medium text-[var(--text-primary)]">{t("modelDetailsTitle")}</h2>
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
                  {t("estimatedWeight")} <span className="text-red-400">*</span>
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
                  {[
                    { key: "dimensionX", placeholder: locale === "en" ? "X (width)"  : "X (en)" },
                    { key: "dimensionY", placeholder: locale === "en" ? "Y (length)" : "Y (boy)" },
                    { key: "dimensionZ", placeholder: locale === "en" ? "Z (height)" : "Z (yükseklik)" },
                  ].map((d) => (
                    <input key={d.key} type="number" placeholder={d.placeholder} min="0"
                      value={(meta as any)[d.key]} onChange={(e) => updateMeta(d.key as any, e.target.value)}
                      className="w-full h-10 px-3 text-sm rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] outline-none focus:border-[#FF6B35] transition-colors placeholder:text-[var(--text-tertiary)]" />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP: PRICING */}
          {step === "pricing" && (
            <div className="flex flex-col gap-5">
              <h2 className="font-medium text-[var(--text-primary)]">{t("licensePricingTitle")}</h2>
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
            </div>
          )}

          {/* STEP: REVIEW */}
          {step === "review" && (
            <div className="flex flex-col gap-4">
              <h2 className="font-medium text-[var(--text-primary)]">{t("reviewPublishTitle")}</h2>
              <div className="bg-[var(--bg-secondary)] border border-[var(--border)] rounded-2xl overflow-hidden">
                {[
                  { label: t("fileLabel"),  value: file?.name ?? "—" },
                  { label: t("titleTr"), value: meta.title },
                  { label: t("titleEn"), value: meta.titleEn },
                  { label: t("category"),  value: (locale === "en" ? CATEGORIES.find(c => c.id === meta.category)?.name_en : CATEGORIES.find(c => c.id === meta.category)?.name_tr) ?? "—" },
                  { label: t("licenseLabel"),    value: LICENSES.find(l => l.value === meta.license)?.label ?? "—" },
                  { label: t("priceLabel"),     value: meta.isFree ? t("publishFree") : `₺ ${meta.basePrice}` },
                  { label: t("weightLabel"),   value: meta.weightGrams ? t("grams", { n: meta.weightGrams }) : "—" },
                  { label: t("rotationLabel"),  value: `X:${formatRad(rotation.x)} Y:${formatRad(rotation.y)} Z:${formatRad(rotation.z)}` },
                  { label: t("photoLabel"),  value: photos.length > 0 ? t("photoCount", { n: photos.length }) : t("none") },
                  { label: t("thumbnailLabel"), value: thumbnailDataUrlRef.current ? t("ready") : t("notUploaded") },
                ].map((row, i) => (
                  <div key={row.label} className={cn("flex items-center gap-3 px-4 py-3", i !== 0 && "border-t border-[var(--border)]")}>
                    <span className="text-xs text-[var(--text-tertiary)] w-24 shrink-0">{row.label}</span>
                    <span className={cn("text-sm truncate",
                      row.label === t("thumbnailLabel") && thumbnailDataUrlRef.current ? "text-[#10B981]" : "text-[var(--text-primary)]"
                    )}>{row.value}</span>
                  </div>
                ))}
              </div>
              <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl px-4 py-3 flex gap-2 text-xs text-amber-700 dark:text-amber-400">
                <Info size={14} className="shrink-0 mt-0.5" />
                <span>{t("reviewNotice")}</span>
              </div>
              <button onClick={handlePublish} disabled={uploading}
                className="w-full h-11 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] disabled:opacity-60 transition-all flex items-center justify-center gap-2">
                {uploading ? (
                  <><div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> {t("publishing")}</>
                ) : (
                  <><Upload size={16} /> {t("publish")}</>
                )}
              </button>
            </div>
          )}

          {/* Nav */}
          {step !== "review" && (
            <div className="flex gap-3 mt-auto pt-4 border-t border-[var(--border)]">
              {step !== "file" && (
                <button onClick={prevStep}
                  className="flex-1 h-10 rounded-xl border border-[var(--border)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors">
                  {t("back")}
                </button>
              )}
              <button onClick={nextStep} disabled={!canAdvance()}
                className="flex-1 h-10 rounded-xl bg-[#FF6B35] text-white text-sm font-medium hover:bg-[#e85e2a] disabled:opacity-40 disabled:cursor-not-allowed transition-all">
                {step === "pricing" ? t("reviewBtn") : t("next")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}