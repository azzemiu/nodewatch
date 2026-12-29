import { CalendarCheck, CircleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Count, Initials } from '../demo/parts';
import { type Person, SAM, type Task, TASK_STATES } from '../demo/scenario';
import { Swap } from '../demo/swap';
import { useMoves } from '../demo/use-moves';
import { Section } from '../section';
import { BOARD_ID } from '../sections';
import { act, actionFor, FIRST_BOARD, TEAM } from './board-state';

/** Who looks at the board. Radio buttons, so that the keyboard works without extra code. */
function Viewpoint({ person, onChange }: { person: Person; onChange: (person: Person) => void }) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="type-label mb-2 text-muted-foreground">Use the board as</legend>
      <div className="grid grid-cols-3 gap-1 rounded-xl border bg-surface p-1 max-[18rem]:grid-cols-1 sm:inline-grid">
        {TEAM.map((member) => (
          <label
            key={member.person.name}
            className="landing-viewpoint flex min-h-13 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 has-focus-visible:outline-2 has-focus-visible:outline-ring sm:px-3.5"
          >
            <input
              type="radio"
              name={name}
              checked={member.person === person}
              onChange={() => onChange(member.person)}
              className="sr-only"
            />
            <span className="hidden sm:block">
              <Initials person={member.person} />
            </span>
            <span className="min-w-0 leading-5">
              <span className="block truncate font-semibold">
                {member.person.name.split(' ')[0]}
              </span>
              <span className="type-small block text-muted-foreground">{member.role}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface CardProps {
  task: Task;
  person: Person;
  onAct: () => void;
}

function Card({ task, person, onAct }: CardProps) {
  const { title, state, assignee, isIncidentTask } = task;
  const action = actionFor(task, person);
  const incident = { 'To do': 'Open', 'In progress': 'Acknowledged', Done: 'Resolved' }[state];
  return (
    <li
      data-task={title}
      data-move={title}
      data-lift
      tabIndex={-1}
      className={cn(
        'relative rounded-xl border bg-background p-4 outline-none',
        isIncidentTask && 'border-brand',
      )}
    >
      <span className="block leading-5 font-semibold text-pretty">{title}</span>
      <span className="type-small mt-1 flex items-center gap-1.5 text-muted-foreground">
        {isIncidentTask ? (
          <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
        ) : (
          <CalendarCheck aria-hidden="true" className="size-4 shrink-0" />
        )}
        {isIncidentTask ? `Incident: ${incident}` : 'Planned work'}
      </span>
      <div className="mt-3 flex h-9 items-center gap-2 max-md:h-11 max-[18rem]:h-auto max-[18rem]:flex-col max-[18rem]:items-start pointer-coarse:h-11 max-[18rem]:pointer-coarse:h-auto">
        <Swap
          id={assignee?.initials ?? 'none'}
          from={[0, 4]}
          className="min-w-0 flex-1 max-[18rem]:max-w-full"
          contentClassName="flex items-center gap-2"
        >
          {/* Three narrow columns have room for the name only. */}
          <span className="shrink-0 md:max-lg:hidden">
            <Initials person={assignee} />
          </span>
          <span className="type-small truncate">
            {assignee && <span className="sr-only">Assigned to </span>}
            {assignee?.name ?? 'Unassigned'}
          </span>
        </Swap>
        {action && (
          <Button
            variant={assignee === person ? 'default' : 'secondary'}
            className="max-md:h-11 max-md:px-4 pointer-coarse:h-11"
            aria-label={`${action}: ${title}`}
            onClick={onAct}
          >
            {action}
          </Button>
        )}
      </div>
    </li>
  );
}

/** A small board that really works. Each person can do what the role allows. */
export function TeamBoard() {
  const [person, setPerson] = useState(SAM);
  const [board, setBoard] = useState(FIRST_BOARD);
  const [moves, setMoves] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  const changed = useRef<string>(undefined);
  useMoves(area, moves);

  // A card gets a new element in another column, so the focus has to follow it.
  useEffect(() => {
    if (changed.current === undefined) return;
    const card = [...(area.current?.querySelectorAll<HTMLElement>('[data-task]') ?? [])].find(
      ({ dataset }) => dataset['task'] === changed.current,
    );
    changed.current = undefined;
    (card?.querySelector('button') ?? card)?.focus({ preventScroll: true });
  }, [moves]);

  const update = (next: typeof board, title?: string) => {
    changed.current = title;
    setBoard(next);
    setMoves(moves + 1);
  };
  /** The news of the person before would hide what this one can do. */
  const look = (next: Person) => {
    setPerson(next);
    setBoard({ ...board, news: '' });
  };
  const isUnchanged = board.tasks === FIRST_BOARD.tasks;
  const isViewer = TEAM.find((member) => member.person === person)?.role === 'Viewer';
  const hint = isViewer
    ? 'Lena can read everything, so there are no buttons. Viewers get no tasks either.'
    : `You are ${person.name.split(' ')[0]}. Take a task, start it, finish it.`;

  return (
    <Section
      id={BOARD_ID}
      isStacked
      title="Repairs and planned work share one board."
      text="The incident brings its own task, next to everything else the team has to do. Roles decide who can move it. Try all three."
    >
      <div className="mt-12 flex flex-col gap-5 lg:mt-16 lg:flex-row lg:items-end lg:justify-between">
        <Viewpoint person={person} onChange={look} />
        <div className="flex min-h-12 max-w-xl items-center gap-3 lg:text-right">
          <p role="status" className="flex-1 leading-6 text-pretty text-muted-foreground">
            {board.news || hint}
          </p>
          {!isUnchanged && (
            <Button
              variant="ghost"
              className="max-md:h-11 pointer-coarse:h-11"
              onClick={() => update(FIRST_BOARD)}
            >
              Reset board
            </Button>
          )}
        </div>
      </div>
      <div ref={area} className="relative mt-6 grid grid-cols-1 gap-3 md:grid-cols-3 lg:gap-4">
        {TASK_STATES.map((state) => {
          const tasks = board.tasks.filter((task) => task.state === state);
          return (
            <div
              key={state}
              role="group"
              aria-label={state}
              className="rounded-2xl bg-surface p-3 md:min-h-[25rem]"
            >
              <h3 className="flex items-baseline justify-between px-1.5 pt-1 pb-3 font-semibold">
                {state}
                <span className="text-muted-foreground tabular-nums">
                  <Count value={tasks.length} />
                </span>
              </h3>
              {/* An empty column still shows that cards can go there. */}
              <ul className="landing-column flex min-h-14 flex-col gap-2.5" data-empty="No tasks">
                {tasks.map((task) => (
                  <Card
                    key={task.title}
                    task={task}
                    person={person}
                    onAct={() => update(act(board, task.title, person), task.title)}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-5 text-muted-foreground">
        Starting the incident’s task also acknowledges the incident. The task is done when the
        incident is resolved. People and tasks are sample data.
      </p>
    </Section>
  );
}
