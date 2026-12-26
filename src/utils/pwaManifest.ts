export interface OmniManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

export interface OmniWebManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: "standalone";
  background_color: string;
  theme_color: string;
  prefer_related_applications: boolean;
  icons: OmniManifestIcon[];
}

export const OMNI_CANONICAL_MANIFEST: OmniWebManifest = {
  id: "/",
  name: "Omni",
  short_name: "Omni",
  description: "Omni — fast, intelligent AI assistant.",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#09090B",
  theme_color: "#2563EB",
  prefer_related_applications: false,
  icons: [
    {
      src: "/pwa-192x192.png",
      sizes: "192x192",
      type: "image/png",
      purpose: "any",
    },
    {
      src: "/pwa-512x512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "any",
    },
    {
      src: "/pwa-maskable-512x512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
    {
      src: "/omni-icon.svg",
      sizes: "any",
      type: "image/svg+xml",
      purpose: "any",
    },
  ],
};

export const OMNI_CANONICAL_MANIFEST_JSON = `${JSON.stringify(
  OMNI_CANONICAL_MANIFEST,
  null,
  2
)}\n`;

export const OMNI_MANIFEST_HEADERS: Record<string, string> = {
  "Content-Type": "application/manifest+json; charset=utf-8",
  "Cache-Control": "public, max-age=0, must-revalidate",
};
