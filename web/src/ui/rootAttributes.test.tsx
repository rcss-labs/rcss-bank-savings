import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import {
  Button,
  Card,
  ConfirmBar,
  DataList,
  DefinitionList,
  Dialog,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  Money,
  Notice,
  Page,
  ProgressBar,
  RadioGroup,
  Spinner,
  Tag,
  UserText,
} from '.';

const extra = { id: 'root-x', 'aria-describedby': 'other', 'data-probe': 'yes' };

// Each case builds the component with the extra attributes and names the element that must carry them.
const cases: Array<[string, (props: typeof extra) => ReactElement, string]> = [
  ['Button', (p) => <Button {...p}>x</Button>, 'button'],
  [
    'LinkButton',
    (p) => (
      <LinkButton to="/a" {...p}>
        x
      </LinkButton>
    ),
    'a',
  ],
  ['Card', (p) => <Card {...p} />, 'div'],
  ['ConfirmBar', (p) => <ConfirmBar {...p} />, 'div'],
  ['Tag', (p) => <Tag {...p}>x</Tag>, 'span'],
  [
    'Notice',
    (p) => (
      <Notice tone="info" {...p}>
        x
      </Notice>
    ),
    'div',
  ],
  ['ProgressBar', (p) => <ProgressBar value={1} max={2} label="p" {...p} />, 'div'],
  ['Spinner', (p) => <Spinner label="s" {...p} />, 'span'],
  ['LoadingState', (p) => <LoadingState label="l" {...p} />, 'div'],
  ['Money', (p) => <Money agorot={1} format={String} {...p} />, 'bdi'],
  ['UserText', (p) => <UserText {...p}>x</UserText>, 'span'],
  ['EmptyState', (p) => <EmptyState title="t" {...p} />, 'div'],
  ['ErrorState', (p) => <ErrorState title="t" {...p} />, 'div'],
  ['DefinitionList', (p) => <DefinitionList items={[]} {...p} />, 'dl'],
  ['RadioGroup', (p) => <RadioGroup legend="l" options={[]} value="" onChange={() => {}} {...p} />, 'div'],
  ['Page', (p) => <Page title="t" {...p} />, 'div'],
  ['Dialog', (p) => <Dialog open={false} onClose={() => {}} title="t" closeLabel="c" {...p} />, 'dialog'],
  ['DataList', (p) => <DataList caption="c" columns={[]} rows={[1]} rowKey={String} {...p} />, 'table'],
];

describe('shared components forward DOM attributes to their root', () => {
  it.each(cases)('%s', (_name, build, tag) => {
    const { container } = render(build(extra));
    const root = container.querySelector(tag);
    expect(root).toHaveAttribute('data-probe', 'yes');
    expect(root).toHaveAttribute('aria-describedby', 'other');
    expect(root).toHaveAttribute('id', 'root-x');
  });
});
