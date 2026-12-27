export function generateStaticParams() {
  return process.env.STATIC_EXPORT === '1' ? [{ slug: '_' }] : [];
}

export default function CategoryLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
