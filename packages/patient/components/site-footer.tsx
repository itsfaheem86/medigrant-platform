import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-background">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 md:flex-row md:justify-between">
        <div className="max-w-sm space-y-2">
          <p className="font-semibold">Medigrant</p>
          <p className="text-sm text-muted-foreground">
            Book appointments with doctors across partner hospitals, online or through the booking assistant.
          </p>
        </div>
        <div className="flex gap-10 text-sm">
          <div className="space-y-2">
            <p className="font-medium">Find care</p>
            <ul className="space-y-1 text-muted-foreground">
              <li><Link href="/doctors" className="hover:text-foreground">Doctors</Link></li>
              <li><Link href="/hospitals" className="hover:text-foreground">Hospitals</Link></li>
            </ul>
          </div>
          <div className="space-y-2">
            <p className="font-medium">Help</p>
            <ul className="space-y-1 text-muted-foreground">
              <li><Link href="/qna" className="hover:text-foreground">Questions</Link></li>
            </ul>
          </div>
        </div>
      </div>
      <p className="border-t py-4 text-center text-xs text-muted-foreground">
        Medigrant does not give medical advice. In an emergency, call your local emergency number.
      </p>
    </footer>
  );
}
