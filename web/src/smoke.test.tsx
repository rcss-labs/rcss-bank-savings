import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './main';
import { render } from './test/render';

describe('smoke', () => {
  it('renders the app root', () => {
    render(<App />);
    expect(screen.getByRole('main')).toBeInTheDocument();
  });
});
