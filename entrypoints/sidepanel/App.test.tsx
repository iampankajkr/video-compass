import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { App } from './App';

it('shows that it is loading before the video is known', () => {
  render(<App />);
  expect(screen.getByRole('status', { name: 'Loading video' })).toBeVisible();
});
