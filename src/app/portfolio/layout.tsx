import { PortfolioTabs } from '@/components/PortfolioTabs';

export default function PortfolioLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container page-shell">
      <PortfolioTabs />
      {children}
    </div>
  );
}
