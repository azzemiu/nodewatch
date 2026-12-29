import { ArrowRight, Plus, Settings, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Choice } from '@/components/shared/choice';
import { Pick } from '@/components/shared/pick';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Example, Section } from './section';

const SIZES = [
  { id: 'small', label: 'Small', text: 'Fits everywhere.' },
  { id: 'large', label: 'Large', text: 'Easier to read from a distance.' },
] as const;

export function Buttons() {
  const [isLoading, setIsLoading] = useState(false);
  return (
    <Section id="buttons" title="Buttons">
      <Example title="Variants">
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="destructive">
          <Trash2 aria-hidden="true" />
          Destructive
        </Button>
        <Button asChild variant="link">
          <a href="#buttons">Link</a>
        </Button>
      </Example>
      <Example title="Sizes">
        <Button size="sm">Small</Button>
        <Button>Default</Button>
        <Button size="lg">
          Large
          <ArrowRight aria-hidden="true" />
        </Button>
        <Button size="icon-sm" variant="outline" aria-label="Add">
          <Plus aria-hidden="true" />
        </Button>
        <Button size="icon" variant="outline" aria-label="Settings">
          <Settings aria-hidden="true" />
        </Button>
      </Example>
      <Example title="States">
        <Button isLoading={isLoading} onClick={() => setIsLoading(true)}>
          <Plus aria-hidden="true" />
          {isLoading ? 'Saving…' : 'Start loading'}
        </Button>
        <Button variant="ghost" disabled={!isLoading} onClick={() => setIsLoading(false)}>
          Stop loading
        </Button>
        <Button disabled>Disabled</Button>
        <Button variant="outline" disabled>
          Disabled
        </Button>
      </Example>
    </Section>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function Option({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      {children}
      <Label htmlFor={id}>{label}</Label>
    </div>
  );
}

export function Forms() {
  const [name, setName] = useState('');
  const isInvalid = name.trim() === '';
  const [size, setSize] = useState<'small' | 'large'>('small');
  return (
    <Section id="forms" title="Form controls">
      <div className="grid gap-6 md:grid-cols-2">
        <Field id="ui-default" label="Default">
          <Input id="ui-default" placeholder="host.example.com" />
        </Field>
        <Field id="ui-required" label="Required">
          <Input
            id="ui-required"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={isInvalid}
            aria-describedby={isInvalid ? 'ui-required-error' : undefined}
          />
          {isInvalid && (
            <p id="ui-required-error" className="type-small text-destructive">
              Enter a name.
            </p>
          )}
        </Field>
        <Field id="ui-readonly" label="Read-only">
          <Input id="ui-readonly" readOnly value="192.0.2.10" className="font-mono" />
        </Field>
        <Field id="ui-disabled" label="Disabled">
          <Input id="ui-disabled" disabled value="Not available" />
        </Field>
        <Field id="ui-textarea" label="Text area">
          <Textarea id="ui-textarea" placeholder="Grows with its content" />
        </Field>
        <Field id="ui-select" label="Select">
          <Select>
            <SelectTrigger id="ui-select" className="w-full">
              <SelectValue placeholder="Choose an interval" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="30">30 seconds</SelectItem>
              <SelectItem value="60">1 minute</SelectItem>
              <SelectItem value="300">5 minutes</SelectItem>
              <SelectItem value="0" disabled>
                Not available
              </SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Separator />
      <div className="flex flex-wrap gap-x-10 gap-y-6">
        <div className="grid content-start gap-3">
          <Option id="ui-checkbox" label="Checkbox">
            <Checkbox id="ui-checkbox" defaultChecked />
          </Option>
          <Option id="ui-checkbox-invalid" label="Invalid checkbox">
            <Checkbox id="ui-checkbox-invalid" aria-invalid />
          </Option>
          <Option id="ui-checkbox-disabled" label="Disabled checkbox">
            <Checkbox id="ui-checkbox-disabled" disabled />
          </Option>
        </div>
        <div className="grid content-start gap-3">
          <Option id="ui-switch" label="Switch">
            <Switch id="ui-switch" defaultChecked />
          </Option>
          <Option id="ui-switch-small" label="Small switch">
            <Switch id="ui-switch-small" size="sm" />
          </Option>
          <Option id="ui-switch-disabled" label="Disabled switch">
            <Switch id="ui-switch-disabled" disabled />
          </Option>
        </div>
        <RadioGroup defaultValue="all" aria-label="Notifications" className="content-start">
          <Option id="ui-radio-all" label="All notifications">
            <RadioGroupItem value="all" id="ui-radio-all" />
          </Option>
          <Option id="ui-radio-none" label="None">
            <RadioGroupItem value="none" id="ui-radio-none" />
          </Option>
        </RadioGroup>
      </div>
      <Example title="Choice: options that need an explanation">
        <div className="w-full max-w-96">
          <Choice label="Size" options={SIZES} value={size} onChange={setSize} />
        </div>
      </Example>
      <Example title="Pick: a filter above a list">
        <Pick label="Size" options={SIZES} value={size} onChange={setSize} />
      </Example>
    </Section>
  );
}
