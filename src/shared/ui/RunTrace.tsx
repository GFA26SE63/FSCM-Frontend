import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from './Button';
import './runTrace.css';

interface TraceStep {
  title: string;
  description: string;
  content: ReactNode;
}

export function RunTrace({ steps, title = 'Các bước xử lý', children }: {
  steps: TraceStep[];
  title?: string;
  children?: ReactNode;
}) {
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, steps.length - 1);
  const current = steps[active];
  if (!current) return null;

  function go(index: number) {
    setSelected(index);
    const target = tabs.current?.querySelectorAll('button')[index];
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function move(event: KeyboardEvent<HTMLButtonElement>) {
    const next = ({
      ArrowLeft: (active + steps.length - 1) % steps.length,
      ArrowRight: (active + 1) % steps.length,
      Home: 0, End: steps.length - 1,
    } as Record<string, number>)[event.key];
    if (next == null) return;
    event.preventDefault();
    go(next);
  }

  return <section className="run-trace stack" aria-label={title}>
    <div className="trace-nav" role="tablist" ref={tabs} aria-label={title}>
      {steps.map((step, index) => <button key={step.title} type="button" role="tab"
        id={id + '-step-' + index} aria-controls={id + '-panel-' + index}
        aria-selected={index === active} tabIndex={index === active ? 0 : -1}
        onClick={() => go(index)} onKeyDown={move}>
        <span aria-hidden="true">{index + 1}</span>{step.title}
      </button>)}
    </div>
    {children}
    {steps.map((step, index) => <div key={step.title} role="tabpanel" tabIndex={0}
      id={id + '-panel-' + index} aria-labelledby={id + '-step-' + index} hidden={index !== active}>
      {index === active && <div className="stack">
        <div className="trace-intro">
          <div className="trace-position">Bước {active + 1}/{steps.length}</div>
          <div>{current.description}</div>
        </div>
        {current.content}
        <div className="row-wrap trace-controls">
          <Button disabled={active === 0} onClick={() => go(active - 1)}><ArrowLeft aria-hidden size={16} /> Bước trước</Button>
          {active < steps.length - 1 && <Button variant="primary" onClick={() => go(active + 1)}>Bước tiếp theo <ArrowRight aria-hidden size={16} /></Button>}
        </div>
      </div>}
    </div>)}
  </section>;
}
