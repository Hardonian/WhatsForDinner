import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';


export const metadata: Metadata = {
  title: 'Nomad - Meal Planner & Health Tracker',
  description: 'Plan meals, track health, and stay connected with your family',
  viewport: 'width=device-width, initial-scale=1',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
