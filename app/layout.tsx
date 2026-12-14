import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource/noto-naskh-arabic/arabic-400.css';
import '@fontsource/noto-naskh-arabic/arabic-700.css';
import type { Metadata } from 'next';
import './globals.css';
import './liquid-glass.css';
import './auth-typography.css';
export const metadata: Metadata = { title: 'SIM-PON • Pondok dalam genggaman', description: 'Satu ruang untuk tumbuh, belajar, dan terhubung. Sistem informasi pondok pesantren.' };
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) { return <html lang="id"><body>{children}</body></html> }
