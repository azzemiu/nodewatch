import { CircleCheck, Inbox, Info, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { CheckStrip } from '@/components/shared/check-strip';
import { Face } from '@/components/shared/face';
import { Notice } from '@/components/shared/notice';
import { ShowMore } from '@/components/shared/show-more';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge, StatusIndicator, STATUSES } from '@/components/shared/status';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { SAMPLE_CHECKS, SAMPLE_HOSTS, SAMPLE_LOG } from './fixtures';
import { Example, Section } from './section';

export function Statuses() {
  return (
    <Section
      id="statuses"
      title="Statuses"
      description="Each has its own shape and text, not only its own color."
    >
      <Example title="StatusBadge">
        {STATUSES.map((status) => (
          <StatusBadge key={status} status={status} />
        ))}
      </Example>
      <Example title="StatusIndicator">
        {STATUSES.map((status) => (
          <StatusIndicator key={status} status={status} />
        ))}
        <StatusIndicator status="operational">With its own text</StatusIndicator>
      </Example>
      <Example title="CheckStrip: successful, failed and missing checks">
        <CheckStrip checks={SAMPLE_CHECKS} className="w-72" />
        <CheckStrip checks={SAMPLE_CHECKS} className="h-4 w-36" />
      </Example>
    </Section>
  );
}

function ShowMoreExample() {
  const [isLoading, setIsLoading] = useState(false);
  return (
    <Example title="ShowMore: the next page of a list">
      <div className="w-full rounded-xl border bg-card">
        <ShowMore what="hosts" isLoading={isLoading} onClick={() => setIsLoading(true)} />
      </div>
    </Example>
  );
}

export function Content() {
  return (
    <Section id="content" title="Cards, badges and avatars">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle asChild>
              <h3>Card title</h3>
            </CardTitle>
            <CardDescription>A card groups one topic. Do not put cards in cards.</CardDescription>
          </CardHeader>
          <CardContent className="type-small">Sample content</CardContent>
          <CardFooter className="gap-2">
            <Button size="sm">Save</Button>
            <Button size="sm" variant="ghost">
              Cancel
            </Button>
          </CardFooter>
        </Card>
        {/* The focus lets the keyboard scroll the box. */}
        <pre
          tabIndex={0}
          role="region"
          aria-label="Sample log"
          className="type-mono overflow-x-auto rounded-xl border bg-surface p-4"
        >
          {SAMPLE_LOG}
        </pre>
      </div>
      <Example title="Face: initials, also of long and foreign names">
        <Face person={{ firstName: 'Zoë', lastName: 'Example' }} />
        <Face person={{ firstName: '花', lastName: '山田' }} />
        <Face person={undefined} />
      </Example>
      <ShowMoreExample />
      <Example title="Badges">
        <Badge>Default</Badge>
        <Badge variant="secondary">Secondary</Badge>
        <Badge variant="outline">Outline</Badge>
        <Badge variant="destructive">Destructive</Badge>
      </Example>
      <Example title="Avatars">
        <Avatar size="sm">
          <AvatarFallback>A</AvatarFallback>
        </Avatar>
        <Avatar>
          <AvatarFallback>AB</AvatarFallback>
        </Avatar>
        <Avatar size="lg">
          <AvatarFallback>AB</AvatarFallback>
        </Avatar>
      </Example>
    </Section>
  );
}

export function Tables() {
  return (
    <Section id="tables" title="Tables">
      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableCaption>Sample data, not measured</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Host</TableHead>
              <TableHead>Address</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SAMPLE_HOSTS.map(({ name, address, location, status }) => (
              <TableRow key={name}>
                <TableCell className="type-mono">{name}</TableCell>
                <TableCell className="type-mono">{address}</TableCell>
                <TableCell>{location}</TableCell>
                <TableCell>
                  <StatusIndicator status={status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
}

export function Feedback() {
  const [progress, setProgress] = useState(40);
  return (
    <Section id="feedback" title="Alerts and progress">
      <div className="grid gap-3">
        <Alert>
          <Info aria-hidden="true" />
          <AlertTitle>Information</AlertTitle>
          <AlertDescription>Something that is good to know.</AlertDescription>
        </Alert>
        <Alert variant="success">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>Something was completed.</AlertDescription>
        </Alert>
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Warning</AlertTitle>
          <AlertDescription>Something needs attention.</AlertDescription>
        </Alert>
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>Something failed.</AlertDescription>
        </Alert>
      </div>
      <Example title="Progress">
        <Progress value={progress} aria-label="Sample progress" className="max-w-sm" />
        <Button
          size="sm"
          variant="outline"
          onClick={() => setProgress((value) => (value >= 100 ? 0 : value + 20))}
        >
          Continue
        </Button>
      </Example>
    </Section>
  );
}

export function States() {
  const [isRetrying, setIsRetrying] = useState(false);
  const [hasEntry, setHasEntry] = useState(false);
  return (
    <Section id="states" title="Loading, empty and error states">
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="justify-center">
          <LoadingState>Loading sample…</LoadingState>
        </Card>
        <Card className="justify-center">
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </CardContent>
        </Card>
        <Card className="justify-center">
          {hasEntry ? (
            <CardContent className="flex items-center justify-between">
              Sample entry
              <Button size="sm" variant="ghost" onClick={() => setHasEntry(false)}>
                Remove
              </Button>
            </CardContent>
          ) : (
            <EmptyState
              Icon={Inbox}
              title="Nothing here yet"
              action={
                <Button size="sm" variant="outline" onClick={() => setHasEntry(true)}>
                  Add sample
                </Button>
              }
            >
              Says what will appear here.
            </EmptyState>
          )}
        </Card>
        <Card className="justify-center">
          <ErrorState isRetrying={isRetrying} onRetry={() => setIsRetrying(true)}>
            Says what the user can do.
          </ErrorState>
        </Card>
      </div>
      <Card className="mt-4 gap-0 overflow-hidden py-0">
        <Notice title="This page may be out of date" onRetry={() => setIsRetrying(true)}>
          For problems that do not stop the work.
        </Notice>
        <Notice title="Signing out was not confirmed" isUrgent>
          For problems that nobody must miss.
        </Notice>
      </Card>
    </Section>
  );
}
