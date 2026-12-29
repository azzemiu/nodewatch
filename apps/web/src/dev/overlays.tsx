import { ChevronDown, Info } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Example, Section } from './section';

export function Navigation() {
  return (
    <Section id="navigation" title="Tabs, breadcrumb and accordion">
      <Example title="Breadcrumb">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink href="#navigation">Parent</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Current page</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </Example>
      <div className="grid gap-6 md:grid-cols-2">
        {(['default', 'line'] as const).map((variant) => (
          <Tabs key={variant} defaultValue="one">
            <TabsList variant={variant} aria-label={`Sample tabs, ${variant}`}>
              <TabsTrigger value="one">First</TabsTrigger>
              <TabsTrigger value="two">Second</TabsTrigger>
              <TabsTrigger value="three" disabled>
                Disabled
              </TabsTrigger>
            </TabsList>
            <TabsContent value="one" className="type-small py-2">
              Content of the first tab
            </TabsContent>
            <TabsContent value="two" className="type-small py-2">
              Content of the second tab
            </TabsContent>
          </Tabs>
        ))}
      </div>
      <Accordion type="single" collapsible className="max-w-xl">
        <AccordionItem value="one">
          <AccordionTrigger>First entry</AccordionTrigger>
          <AccordionContent>Content of the first entry</AccordionContent>
        </AccordionItem>
        <AccordionItem value="two">
          <AccordionTrigger>Second entry</AccordionTrigger>
          <AccordionContent>Content of the second entry</AccordionContent>
        </AccordionItem>
      </Accordion>
    </Section>
  );
}

function Attached() {
  const [isChecked, setIsChecked] = useState(true);
  return (
    <Example title="Attached to an element">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            Menu
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Sample actions</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => toast('Edit was selected')}>Edit</DropdownMenuItem>
          <DropdownMenuCheckboxItem checked={isChecked} onCheckedChange={setIsChecked}>
            Show details
          </DropdownMenuCheckboxItem>
          <DropdownMenuItem disabled>Not available</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline">Popover</Button>
        </PopoverTrigger>
        <PopoverContent aria-labelledby="ui-popover-title">
          <PopoverHeader>
            <PopoverTitle id="ui-popover-title">Popover title</PopoverTitle>
            <PopoverDescription>May contain controls.</PopoverDescription>
          </PopoverHeader>
        </PopoverContent>
      </Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Information">
            <Info aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Information</TooltipContent>
      </Tooltip>
    </Example>
  );
}

function AbovePage() {
  return (
    <Example title="Above the page">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline">Dialog</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit sample</DialogTitle>
            <DialogDescription>Nothing is saved.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="ui-dialog-name">Name</Label>
            <Input id="ui-dialog-name" />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button>Save</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline">Alert dialog</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete sample?</AlertDialogTitle>
            <AlertDialogDescription>
              For actions that cannot be undone. A click outside does not close it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {(['right', 'left', 'bottom'] as const).map((side) => (
        <Sheet key={side}>
          <SheetTrigger asChild>
            <Button variant="outline">Sheet, {side}</Button>
          </SheetTrigger>
          <SheetContent side={side}>
            <SheetHeader>
              <SheetTitle>Sheet title</SheetTitle>
              <SheetDescription>For details next to the page.</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
      ))}
      <ConfirmExample />
    </Example>
  );
}

function Notifications() {
  return (
    <Example title="Notifications">
      <Button variant="outline" onClick={() => toast('Message', { description: 'More text' })}>
        Message
      </Button>
      <Button variant="outline" onClick={() => toast.success('Sample saved')}>
        Success
      </Button>
      <Button variant="outline" onClick={() => toast.warning('Sample warning')}>
        Warning
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.error('Sample failed', {
            action: { label: 'Try again', onClick: () => toast.success('Sample saved') },
          })
        }
      >
        Error with action
      </Button>
    </Example>
  );
}

/** Stays open until the result is known, and explains a failure. */
function ConfirmExample() {
  const [isOpen, setOpen] = useState(false);
  const [problem, setProblem] = useState<string>();
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        ConfirmDialog
      </Button>
      <ConfirmDialog
        isOpen={isOpen}
        onClose={() => {
          setOpen(false);
          setProblem(undefined);
        }}
        title="Remove sample host?"
        action="Remove host"
        problem={problem}
        onConfirm={() => setProblem('This is only an example, so nothing was removed.')}
      >
        <p>It says what happens, and what stays as it is.</p>
      </ConfirmDialog>
    </>
  );
}

export function Overlays() {
  return (
    <Section id="overlays" title="Menus, dialogs and notifications">
      <Attached />
      <AbovePage />
      <Notifications />
    </Section>
  );
}
