import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { QUESTIONS_ID } from './sections';

/** Everything here follows from docs/architecture.md and docs/workspaces.md. */
const QUESTIONS = [
  {
    question: 'Can I use Nodewatch today?',
    answer:
      'Not for monitoring yet. You can create an account, and the rest is in development. This page shows how it is designed to work, with sample data.',
  },
  {
    question: 'What can it monitor?',
    answer:
      'The first version is designed for services that answer over HTTP. You can also register servers, computers and network devices, give them owners and plan work on them. They are shown as Not monitored.',
  },
  {
    question: 'Do I have to install something on my machines?',
    answer:
      'No. HTTP checks run from outside. Agents that report from your own machines are planned for later.',
  },
  {
    question: 'Does an incident close by itself?',
    answer:
      'No. Two successful checks confirm that the service is back. A person then writes down what helped and resolves the incident.',
  },
  {
    question: 'What happens if the checks themselves stop?',
    answer:
      'After two missed minutes, the service becomes Unknown. Nodewatch does not call a service healthy without a recent result.',
  },
  {
    question: 'Who can see my team’s data?',
    answer:
      'Only members of your workspace. Admins configure it, Members work on incidents and tasks, and Viewers can read.',
  },
];

export function Questions() {
  return (
    <section
      id={QUESTIONS_ID}
      aria-labelledby="questions-title"
      tabIndex={-1}
      className="landing-section outline-none"
    >
      <div className="mx-auto grid max-w-7xl gap-x-12 gap-y-8 px-4 py-20 sm:px-6 md:py-28 lg:grid-cols-[1fr_minmax(0,42rem)] lg:px-8 xl:py-32">
        <h2 id="questions-title" className="landing-title">
          Before you ask
        </h2>
        <Accordion type="single" collapsible className="border-t">
          {QUESTIONS.map(({ question, answer }) => (
            <AccordionItem key={question} value={question} className="last:border-b">
              <AccordionTrigger className="py-5 text-lg leading-7">{question}</AccordionTrigger>
              <AccordionContent className="max-w-[60ch] pb-6 text-base leading-7 text-pretty text-muted-foreground">
                {answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
