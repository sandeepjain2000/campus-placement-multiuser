import { headers } from 'next/headers';
import './globals.css';
// Former inline <style> blocks; the CSP blocks inline style tags, a same-origin stylesheet is allowed.
import './component-styles.css';
import { CSPProvider } from '@base-ui/react/csp-provider';
import AuthProvider from '@/components/AuthProvider';
import { ThemeProvider } from '@/components/ThemeProvider';
import { ToastProvider } from '@/components/ToastProvider';
import PreventWheelOnNumberInputs from '@/components/PreventWheelOnNumberInputs';
import TruncationTitleEnhancer from '@/components/TruncationTitleEnhancer';
import GuidedRunnerShell from '@/components/guided/GuidedRunnerShell';
import ClientErrorGuard from '@/components/ClientErrorGuard';

export const metadata = {
  title: 'PlacementHub — Campus Placement & Engagement Platform',
  description: 'A SaaS platform connecting students, employers, and colleges for seamless campus recruitment. Manage placement drives, job postings, applications, and offers in one place.',
  keywords: 'campus placement, recruitment, hiring, college placements, job portal, SaaS',
  icons: {
    icon: [
      { url: '/brand/placementhub-mark.png', type: 'image/png' },
    ],
    apple: '/brand/placementhub-mark.png',
  },
};

/** Allow user zoom (a11y). Do not set maximumScale or user-scalable=no. */
export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

const themeInitScript = `(function(){try{var k='placementhub_theme',t=localStorage.getItem(k);if(t!=='dark'&&t!=='light')t='light';document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`;

export default async function RootLayout({ children }) {
  const nonce = (await headers()).get('x-nonce') || undefined;

  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <body suppressHydrationWarning>
        {/* PH-UI-30: browsers hide the nonce attribute after parsing, so React sees nonce="" on hydration. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        {/* Base UI must not inject inline <style> (CSP blocks it); its CSS is in component-styles.css. */}
        <CSPProvider disableStyleElements>
        <AuthProvider>
          <ThemeProvider>
            <ToastProvider>
              <ClientErrorGuard />
              <PreventWheelOnNumberInputs />
              <TruncationTitleEnhancer />
              <GuidedRunnerShell />
              {children}
            </ToastProvider>
          </ThemeProvider>
        </AuthProvider>
        </CSPProvider>
      </body>
    </html>
  );
}
