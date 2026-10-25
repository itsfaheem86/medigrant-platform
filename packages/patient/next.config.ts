import type { NextConfig } from 'next';

const config: NextConfig = {
  // The chat panel is shared with the embeddable widget, so it is compiled from source here.
  transpilePackages: ['@medigrant/chatbot'],
};

export default config;
