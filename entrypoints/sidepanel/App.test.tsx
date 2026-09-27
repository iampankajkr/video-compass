import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('Video Compass shell', () => {
  it('identifies the product while loading its private settings', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Video Compass' })).toBeVisible();
    expect(screen.getByText('Loading Video Compass…')).toBeVisible();
  });
});
