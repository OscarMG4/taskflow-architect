import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { TASK_STATUSES, Task } from '../../src/domain/task.js';
import type { TaskEvent } from '../../src/domain/task-event.js';

const schema = JSON.parse(
  readFileSync(new URL('../../../contracts/task-event.schema.json', import.meta.url), 'utf8'),
);
const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true });
addFormats.default(ajv);
const validate = ajv.compile(schema);

const NOW = new Date('2026-01-01T09:00:00Z');

function publishedEvents(): TaskEvent[] {
  const task = Task.create({ ownerId: randomUUID(), title: 'Demo', description: '' }, NOW);
  for (const status of ['in_progress', 'completed', 'pending'] as const) {
    task.changeStatus(status, NOW);
  }
  task.delete(NOW);
  return JSON.parse(JSON.stringify(task.pendingEvents()));
}

const sorted = (values: Iterable<string>) => [...new Set(values)].sort();

describe('task event contract', () => {
  it('is met by every event the domain publishes', () => {
    for (const event of publishedEvents()) {
      validate(event);
      expect(validate.errors, event.type).toBeNull();
    }
  });

  it('lists exactly the types and statuses that exist', () => {
    const { type, task } = schema.properties;
    expect(sorted(type.enum)).toEqual(sorted(publishedEvents().map((event) => event.type)));
    expect(sorted(task.properties.status.enum)).toEqual(sorted(TASK_STATUSES));
  });

  it('documents every published field', () => {
    for (const event of publishedEvents()) {
      expect(sorted(Object.keys(event))).toEqual(sorted(Object.keys(schema.properties)));
      expect(sorted(Object.keys(event.task))).toEqual(
        sorted(Object.keys(schema.properties.task.properties)),
      );
    }
  });

  it('rejects a completed task without a completion date', () => {
    const event = publishedEvents().find(({ task }) => task.status === 'completed');
    expect(validate({ ...event, task: { ...event?.task, completedAt: null } })).toBe(false);
  });
});
