import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Card, CardContent } from '@/components/ui/card';
import { getJson, QaEntry } from '@/lib/api';

export default async function QnaPage() {
  const entries = await getJson<QaEntry[]>('/patient/qa');

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Questions</h1>
        <p className="text-muted-foreground">Answers about booking, visits, and our services.</p>
      </div>
      {entries.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">No questions yet.</CardContent>
        </Card>
      ) : (
        <Accordion type="single" collapsible className="rounded-xl border bg-background px-4">
          {entries.map((e) => (
            <AccordionItem key={e.id} value={e.id}>
              <AccordionTrigger className="text-left">{e.question}</AccordionTrigger>
              <AccordionContent className="whitespace-pre-line text-muted-foreground">{e.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}
