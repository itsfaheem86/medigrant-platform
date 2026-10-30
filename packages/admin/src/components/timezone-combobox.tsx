import { Check, ChevronsUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { allTimezones, offsetMinutes, offsetSearchTerms, timezoneOffset } from '@/lib/timezone';

// Searchable timezone picker. Zones are listed from GMT-12 up to GMT+14, then by name. Each zone can be found by name
// ("Kolkata") or by offset ("GMT+5:30").
export function TimezoneCombobox({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (timezone: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const zones = useMemo(
    () =>
      allTimezones()
        .map((tz) => {
          const offset = timezoneOffset(tz);
          return { tz, offset, terms: offsetSearchTerms(offset), minutes: offsetMinutes(offset) };
        })
        .sort((a, b) => a.minutes - b.minutes || a.tz.localeCompare(b.tz)),
    [],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-9 w-full justify-between font-normal"
        >
          <span className="truncate">{value ? `${value} (${timezoneOffset(value)})` : 'Choose a timezone'}</span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          <CommandInput placeholder="Search by city, country or offset..." />
          <CommandList>
            <CommandEmpty>No timezone matches that search.</CommandEmpty>
            <CommandGroup>
              {zones.map(({ tz, offset, terms }) => (
                <CommandItem
                  key={tz}
                  // cmdk filters on this text, so the zone name and every spelling of its offset are searchable.
                  value={`${tz} ${offset} ${terms}`}
                  className="flex w-full items-center gap-2"
                  onSelect={() => {
                    onChange(tz);
                    setOpen(false);
                  }}
                >
                  <Check className={cn('size-4 shrink-0', value === tz ? 'opacity-100' : 'opacity-0')} />
                  <span className="min-w-0 flex-1 truncate">{tz}</span>
                  <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{offset}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
