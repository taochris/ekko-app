import { Suspense } from "react";
import ThemePage from "../../components/ThemePage";

export default async function ThemePorteClef({
  params,
  searchParams,
}: {
  params: Promise<{ theme: string }>;
  searchParams: Promise<{ format?: string; variant?: string }>;
}) {
  const { theme } = await params;
  const { format, variant } = await searchParams;
  return (
    <Suspense>
      <ThemePage
        theme={theme}
        hideImageUpload={false}
        variant="porteClef"
        initialFormat={format}
        initialNfcEnabled={variant === "nfc" ? true : variant === "qr" ? false : undefined}
      />
    </Suspense>
  );
}
