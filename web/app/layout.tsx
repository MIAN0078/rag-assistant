import './globals.css';

export const metadata = {
  title: 'AI Knowledge Assistant',
  description: 'Ask questions about your documents with source-grounded answers',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}