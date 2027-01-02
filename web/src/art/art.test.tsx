import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { type Emblem, emblemFor, emblemVars, Monogram, Stamp } from '.';

const plan = (name: string, is_goal = false) => ({ name, is_goal });

describe('emblemFor', () => {
  it('reads a clear subject in a Hebrew or English name', () => {
    const cases: [string, Emblem][] = [
      ['New bike', 'bike'],
      ['Bicycle fund', 'bike'],
      ['אופניים חדשים', 'bike'],
      ['חיסכון לאופניים', 'bike'],
      ['Summer camp', 'tent'],
      ['School TRIP', 'tent'],
      ['קייטנת קיץ', 'tent'],
      ['הטיול השנתי', 'tent'],
    ];
    for (const [name, emblem] of cases) {
      expect(emblemFor(plan(name, true)), name).toBe(emblem);
      expect(emblemFor(plan(name)), name).toBe(emblem);
    }
  });

  it('does not take a word inside another word', () => {
    expect(emblemFor(plan('Campaign', true))).toBe('target');
  });

  it('reads the goal name when the plan name says nothing, and the plan name wins', () => {
    const named = (name: string, goal_name: string | null) => emblemFor({ name, is_goal: true, goal_name });
    expect(named('Savings', 'Bike')).toBe('bike');
    expect(named('חיסכון', 'אופניים')).toBe('bike');
    expect(named('Summer camp', 'Bike')).toBe('tent');
    expect(named('Savings', null)).toBe('target');
  });

  it('gives a goal without a known word the target', () => {
    expect(emblemFor(plan('Lego castle', true))).toBe('target');
    expect(emblemFor(plan('טירת לגו', true))).toBe('target');
  });

  it('gives other plans sprout or coins, steadily, by name', () => {
    const names = ['a', 'b', 'c', 'Rainy day', 'חיסכון'];
    const first = names.map((name) => emblemFor(plan(name)));
    expect(names.map((name) => emblemFor(plan(name)))).toEqual(first);
    expect(new Set(first)).toEqual(new Set(['sprout', 'coins']));
  });

  // A screen that holds the whole plan and one that holds only its name must draw the same stamp.
  it('ignores any other field of the plan it is handed', () => {
    const named = { name: 'Savings', goal_name: null, is_goal: false };
    for (const plan_type_id of [1, 2, 3]) {
      const whole = { ...named, id: 7, plan_type_id, status: 'active' };
      expect(emblemFor(whole), `type ${plan_type_id}`).toBe(emblemFor(named));
    }
  });
});

describe('emblemVars', () => {
  it('gives the three colours of the family; target shares the blue of bike', () => {
    expect(emblemVars('sprout')).toEqual({
      '--plan-deep': '#0b5a63',
      '--plan-mid': '#0a9aa6',
      '--plan-pale': '#dcf2f3',
    });
    expect(emblemVars('target')).toEqual(emblemVars('bike'));
  });
});

describe('Stamp and Monogram', () => {
  it('are decorative, and stamps on one page keep their own masks', () => {
    const { container } = render(
      <>
        <Stamp emblem="bike" />
        <Stamp emblem="bike" size={72} />
        <Monogram name="  נועה" />
      </>,
    );
    const ids = [...container.querySelectorAll('mask')].map((mask) => mask.id);
    expect(new Set(ids).size).toBe(2);
    for (const element of container.children) expect(element.getAttribute('aria-hidden')).toBe('true');
    expect(container.lastElementChild?.textContent).toBe('נ');
    expect(container.querySelectorAll('svg')[1]?.getAttribute('height')).toBe('86.4');
  });
});
