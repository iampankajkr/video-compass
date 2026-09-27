import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('Video Compass shell', () => {
  it('identifies the product and waits for a supported YouTube video', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Video Compass' })).toBeVisible();
    expect(screen.getByText('Open a YouTube video to begin')).toBeVisible();
  });
});
