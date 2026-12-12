import css from "../../templates/invoice/invoice.css";
import inter400 from "../../assets/fonts/inter-latin-400-normal.woff2";
import inter500 from "../../assets/fonts/inter-latin-500-normal.woff2";
import inter600 from "../../assets/fonts/inter-latin-600-normal.woff2";
import inter700 from "../../assets/fonts/inter-latin-700-normal.woff2";
import archivoBlack from "../../assets/fonts/archivo-black-latin-400-normal.woff2";
import cmtLogo from "../../assets/branding/cmt-logo-horizontal.png";
import type { TemplateAssets } from "../../templates/invoice/renderInvoice.ts";

export const templateAssets: TemplateAssets = {
  css,
  fonts: [
    { family: "Inter", weight: 400, dataUri: inter400 },
    { family: "Inter", weight: 500, dataUri: inter500 },
    { family: "Inter", weight: 600, dataUri: inter600 },
    { family: "Inter", weight: 700, dataUri: inter700 },
    { family: "Archivo Black", weight: 400, dataUri: archivoBlack },
  ],
};

export const defaultLogoDataUri: string = cmtLogo;
