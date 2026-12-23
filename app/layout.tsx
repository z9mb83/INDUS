import type { Metadata } from 'next';
import { Cormorant_Garamond, Fraunces, Geist, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const geist = Geist({ subsets: ['latin', 'latin-ext'], variable: '--font-geist' });
const cormorant = Cormorant_Garamond({ subsets: ['latin', 'latin-ext'], weight: ['500', '600'], style: ['normal', 'italic'], variable: '--font-cormorant' });
const fraunces = Fraunces({ subsets: ['latin', 'latin-ext'], style: ['normal', 'italic'], variable: '--font-fraunces' });
const mono = JetBrains_Mono({ subsets: ['latin', 'latin-ext'], variable: '--font-jbmono' });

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
    <html lang="en" data-scroll-behavior="smooth" className={`${geist.variable} ${cormorant.variable} ${fraunces.variable} ${mono.variable}`} suppressHydrationWarning>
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
