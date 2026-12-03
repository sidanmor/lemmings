import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';

export async function GET(context) {
  const posts = await getCollection('blog');
  const sorted = posts
    .filter((p) => p.data.date)
    .sort((a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime());

  return rss({
    title: 'Lemmings Blog',
    description: 'Development stories, including the original Squad blog archive.',
    site: new URL(import.meta.env.BASE_URL, context.site ?? 'https://sidanmor.github.io/lemmings/'),
    items: sorted.map((post) => ({
      title: post.data.title ?? post.id,
      pubDate: new Date(post.data.date),
      description: post.data.description ?? '',
      link: `${import.meta.env.BASE_URL}blog/${post.id}/`,
    })),
    customData: '<language>en-us</language>',
  });
}
