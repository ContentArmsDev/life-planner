import { useState } from 'react';
import { usePlanner } from '../lib/planner';
import { byUrgency, describeDateInline } from '../lib/schedule';
import type { Project } from '../lib/types';
import { ProjectEditor } from '../ui/editors';
import { Plant } from '../ui/Plant';
import { QuickAdd } from '../ui/QuickAdd';
import { TaskRow } from '../ui/TaskRow';
import { PixelIcon } from '../ui/PixelIcon';

function useSteps(id: string) {
  const { data } = usePlanner();
  const steps = data.tasks.filter((t) => t.project_id === id).sort(byUrgency);
  return { open: steps.filter((t) => !t.done_at), done: steps.filter((t) => t.done_at), total: steps.length };
}

function Planted({ project }: { project: Project }) {
  const { today } = usePlanner();
  const { open, done, total } = useSteps(project.id);
  const finished = project.status === 'done';
  return (
    <li>
      <a href={`#/projects/${project.id}`}>
        <Plant id={project.id} steps={total} done={done.length} finished={finished} />
        <span className="project-title">{project.title}</span>
        <span className="project-next">{finished ? 'In full bloom' : open[0] ? `Next: ${open[0].title}` : total ? 'Every step is done' : 'No steps yet'}</span>
        <span className="project-meta">
          {total > 0 && <span>{done.length} of {total} done</span>}
          {project.due_date && !finished && <span className={project.due_date < today ? 'late' : ''}>Finish by {describeDateInline(project.due_date, today)}</span>}
          {project.priority === 'high' && !finished && <span className="priority high">High priority</span>}
        </span>
      </a>
    </li>
  );
}

/** Each project is a plant in the meadow. A finished step is a leaf, and a finished project is in flower. */
export function Projects() {
  const { data } = usePlanner();
  const [adding, setAdding] = useState(false);
  const projects = [...data.projects].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || byUrgency(a, b));
  return (
    <>
      <header className="sky-head">
        <h1>Projects</h1>
        <button type="button" className="primary" onClick={() => setAdding(true)}><PixelIcon name="projects" size={18} />Plant a project</button>
      </header>
      {projects.length > 0 && <ul className="garden">{projects.map((p) => <Planted key={p.id} project={p} />)}</ul>}
      <section className="layer depth-0">
        <div className="layer-in">
          <p className="empty">{projects.length
            ? 'Projects are for spare time. When you have a free stretch, Today suggests the next step of one.'
            : 'Plant something you’d like to get done one day. It grows a leaf for every step you finish, and flowers when it’s done.'}</p>
        </div>
      </section>
      {adding && <ProjectEditor project={{}} onClose={() => setAdding(false)} />}
    </>
  );
}

export function ProjectPage({ id }: { id: string }) {
  const { data, save, today } = usePlanner();
  const [editing, setEditing] = useState(false);
  const project = data.projects.find((p) => p.id === id);
  const { open, done, total } = useSteps(id);
  if (!project) {
    return <><header className="sky-head"><h1>Projects</h1></header><section className="layer depth-0"><p className="layer-in empty">This project no longer exists. <a href="#/projects">See your projects</a></p></section></>;
  }
  const finished = project.status === 'done';
  return (
    <>
      <header className="sky-head">
        <div>
          <a className="back" href="#/projects">All projects</a>
          <h1>{project.title}</h1>
          <p>{total > 0 && `${done.length} of ${total} steps done. `}{project.due_date && `Finish by ${describeDateInline(project.due_date, today)}.`}</p>
        </div>
        <button type="button" onClick={() => setEditing(true)}>Edit project</button>
      </header>
      <div className="specimen"><Plant id={project.id} steps={total} done={done.length} finished={finished} /></div>
      <section className="layer depth-0">
        <div className="layer-in stack">
          {project.notes && <p className="notes">{project.notes}</p>}
          {!finished && <QuickAdd projectId={id} label="Add a step" />}
          {!total && <p className="empty">Break the project into small steps, so there’s always an easy next one.</p>}
          <ul className="tasks">{open.map((t) => <TaskRow key={t.id} task={t} showProject={false} />)}</ul>
          <button type="button" className={!finished && total > 0 && !open.length ? 'primary' : ''}
            onClick={() => void save('projects', { ...project, status: finished ? 'active' : 'done' })}>
            {finished ? 'Reopen project' : 'Finish project'}
          </button>
        </div>
      </section>
      {done.length > 0 && (
        <section className="layer depth-1">
          <div className="layer-in stack">
            <h2>Done</h2>
            <ul className="tasks">{done.map((t) => <TaskRow key={t.id} task={t} showProject={false} />)}</ul>
          </div>
        </section>
      )}
      {editing && <ProjectEditor project={project} onClose={() => setEditing(false)} />}
    </>
  );
}
