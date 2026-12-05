import { redirect } from "next/navigation";

// Katalog (model listeleme/filtreleme) /catalog'a taşındı; ana sayfa artık toplu sipariş tanıtım sayfası.
// Eskiden burası kalıcı (308) yönlendirmeyle ana sayfaya gidiyordu; tarayıcılar 308'i önbelleğe aldığı için
// katalog bu adrese geri alınmadı. GEÇİCİ yönlendirme: ileride adres yeniden değişebilir.
// /models/[id] (model detay sayfası) bundan etkilenmez.
export default async function ModelsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect(`/${locale}/catalog`);
}
