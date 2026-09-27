import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('Video Compass shell', () => {
  it('identifies the product while loading context', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Video Compass' })).toBeVisible();
    expect(screen.getByLabelText('Loading video context')).toBeVisible();
  });
});
