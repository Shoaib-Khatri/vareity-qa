import type { Metadata } from 'next';
import { Cormorant_Garamond, Inter, JetBrains_Mono } from 'next/font/google';
import { ThemeProvider } from '@/components/ThemeProvider';
import './globals.css';

const cormorantGaramond = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-display',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Verity QA — Automated Cloud Browser Testing Agent',
  description:
    'Analyze GitHub codebases, generate and edit Playwright test suites with AI, and execute tests in real Browserbase cloud browsers with live logs and visual recordings.',
  openGraph: {
    title: 'Verity QA — Automated Cloud Browser Testing Agent',
    description:
      'Analyze GitHub codebases, generate and edit Playwright test suites with AI, and execute tests in real Browserbase cloud browsers with live logs and visual recordings.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Verity QA — Automated Cloud Browser Testing Agent',
    description:
      'Analyze GitHub codebases, generate and edit Playwright test suites with AI, and execute tests in real Browserbase cloud browsers with live logs and visual recordings.',
  },
};

const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('verity-theme');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (stored === 'dark' || (!stored && prefersDark)) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${cormorantGaramond.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        suppressHydrationWarning
        className="bg-canvas text-ink font-sans antialiased selection:bg-primary/20 selection:text-ink transition-colors duration-150"
      >
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
