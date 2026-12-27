export function generateStaticParams() {
  return process.env.STATIC_EXPORT === '1' ? [{ id: '_' }] : [];
}

export default function AdminStoryLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
