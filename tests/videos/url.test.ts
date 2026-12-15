import { describe, expect, it } from 'vitest';
import { findVideoUrl, isPlainYouTube, parseVideoUrl, VIDEO_CATEGORIES, videoFromLink } from '@/lib/videos/url';

const reel = (id: string) => ({ source: 'instagram', id, url: `https://www.instagram.com/reel/${id}/` });
const short = (id: string) => ({ source: 'youtube', id, url: `https://www.youtube.com/shorts/${id}` });

describe('parseVideoUrl', () => {
  it.each([
    'https://www.instagram.com/reel/C9xYz_1/?igsh=abc',
    'https://www.instagram.com/reel/C9xYz_1/',
    'https://instagram.com/reel/C9xYz_1',
    'https://www.instagram.com/reels/C9xYz_1/?utm_source=ig_web_copy_link',
    'https://www.instagram.com/p/C9xYz_1/',
    'https://www.instagram.com/tv/C9xYz_1/',
    'https://m.instagram.com/reel/C9xYz_1/',
    'https://www.instagram.com/marc_cocina/reel/C9xYz_1/',
  ])('reconoce el reel %s', (u) => {
    expect(parseVideoUrl(u)).toEqual(reel('C9xYz_1'));
  });

  it.each([
    'https://youtube.com/shorts/abc123DEF45?si=x',
    'https://www.youtube.com/shorts/abc123DEF45',
    'https://m.youtube.com/shorts/abc123DEF45?feature=share',
  ])('reconoce el Short %s', (u) => {
    expect(parseVideoUrl(u)).toEqual(short('abc123DEF45'));
  });

  it.each([
    'https://www.youtube.com/watch?v=abc123DEF45',
    'https://youtu.be/abc123DEF45',
    'https://www.instagram.com/marc/',
    'https://www.tiktok.com/@a/video/1',
    'hola que tal',
    '',
    'https://www.instagram.com/reel/',
  ])('no es vídeo: %s', (u) => {
    expect(parseVideoUrl(u)).toBeNull();
  });
});

describe('isPlainYouTube', () => {
  it('watch, youtu.be y live son YouTube normal; un Short no', () => {
    expect(isPlainYouTube('https://www.youtube.com/watch?v=abc')).toBe(true);
    expect(isPlainYouTube('https://youtu.be/abc')).toBe(true);
    expect(isPlainYouTube('https://www.youtube.com/live/abc')).toBe(true);
    expect(isPlainYouTube('https://www.youtube.com/shorts/abc')).toBe(false);
    expect(isPlainYouTube('https://example.com')).toBe(false);
  });
});

describe('videoFromLink', () => {
  it('acepta un Short, un reel y también un vídeo normal de YouTube (movido a mano)', () => {
    expect(videoFromLink('https://www.youtube.com/shorts/abc')).toMatchObject({ source: 'youtube', id: 'abc' });
    expect(videoFromLink('https://www.youtube.com/watch?v=xyz&t=3')).toMatchObject({ source: 'youtube', id: 'xyz' });
    expect(videoFromLink('https://youtu.be/xyz')).toMatchObject({ source: 'youtube', id: 'xyz' });
    expect(videoFromLink('https://www.instagram.com/reel/X1/')).toMatchObject({ source: 'instagram', id: 'X1' });
    expect(videoFromLink('https://example.com/v')).toBeNull();
    expect(videoFromLink(null)).toBeNull();
  });
});

describe('findVideoUrl', () => {
  it('encuentra el vídeo dentro de un texto', () => {
    expect(findVideoUrl('Mira esto https://www.instagram.com/reel/X1/ 😋')).toEqual(reel('X1'));
    expect(findVideoUrl('https://youtu.be/abc y nada más')).toBeNull();
  });
});

it('categorías fijas, Otros al final', () => {
  expect(VIDEO_CATEGORIES).toEqual(['Recetas', 'Fit', 'Trucos de cocina', 'Coche', 'Otros']);
});
