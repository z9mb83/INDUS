import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

// The fonts live in app/fonts (all under the SIL Open Font License), so a build never has to download them.
// Each has a basic Latin file and an extended one, which holds the rupee sign.
const geist = localFont({
  src: [
    { path: './fonts/geist-latin.woff2', weight: '100 900', style: 'normal' },
  ],
  variable: '--font-geist',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' }],
  adjustFontFallback: 'Arial',
});
const geistExt = localFont({
  src: [
    { path: './fonts/geist-latin-ext.woff2', weight: '100 900', style: 'normal' },
  ],
  variable: '--font-geist-ext',
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' }],
  adjustFontFallback: false,
  preload: false,
});
const cormorant = localFont({
  src: [
    { path: './fonts/cormorant-latin.woff2', weight: '500 600', style: 'normal' },
    { path: './fonts/cormorant-latin-italic.woff2', weight: '500 600', style: 'italic' },
  ],
  variable: '--font-cormorant',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' }],
  adjustFontFallback: 'Times New Roman',
});
const cormorantExt = localFont({
  src: [
    { path: './fonts/cormorant-latin-ext.woff2', weight: '500 600', style: 'normal' },
    { path: './fonts/cormorant-latin-ext-italic.woff2', weight: '500 600', style: 'italic' },
  ],
  variable: '--font-cormorant-ext',
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' }],
  adjustFontFallback: false,
  preload: false,
});
const fraunces = localFont({
  src: [
    { path: './fonts/fraunces-latin.woff2', weight: '100 900', style: 'normal' },
    { path: './fonts/fraunces-latin-italic.woff2', weight: '100 900', style: 'italic' },
  ],
  variable: '--font-fraunces',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' }],
  adjustFontFallback: 'Times New Roman',
});
const frauncesExt = localFont({
  src: [
    { path: './fonts/fraunces-latin-ext.woff2', weight: '100 900', style: 'normal' },
    { path: './fonts/fraunces-latin-ext-italic.woff2', weight: '100 900', style: 'italic' },
  ],
  variable: '--font-fraunces-ext',
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' }],
  adjustFontFallback: false,
  preload: false,
});
const mono = localFont({
  src: [
    { path: './fonts/jetbrains-mono-latin.woff2', weight: '100 800', style: 'normal' },
  ],
  variable: '--font-jbmono',
  declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' }],
  adjustFontFallback: 'Arial',
});
const monoExt = localFont({
  src: [
    { path: './fonts/jetbrains-mono-latin-ext.woff2', weight: '100 800', style: 'normal' },
  ],
  variable: '--font-jbmono-ext',
  declarations: [{ prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' }],
  adjustFontFallback: false,
  preload: false,
});

export const metadata: Metadata = {
  title: 'INDUS · Homes, developments and restaurants, designed by description',
  description:
    'INDUS designs family homes and residential-commercial developments from a plain-English brief: rule-checked floor plans, site plans and feasibility.',
};

/**
 * Pick the mode before the first paint, so the page never flashes the wrong theme:
 * the studios fix it (family studio residential, builder studio commercial); elsewhere
 * it is the visitor's last choice.
 */
const MODE_SCRIPT = `(function(){try{var p=location.pathname,m=p.indexOf('/projects')===0?'commercial':p.indexOf('/studio')===0?'residential':p.indexOf('/venue')===0?'hospitality':localStorage.getItem('indus-mode');document.documentElement.dataset.mode=m==='commercial'||m==='hospitality'?m:'residential';}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={[geist, geistExt, cormorant, cormorantExt, fraunces, frauncesExt, mono, monoExt].map((f) => f.variable).join(' ')} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MODE_SCRIPT }} />
        <noscript>
          <style>{'.reveal{opacity:1;transform:none}'}</style>
        </noscript>
      </head>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
