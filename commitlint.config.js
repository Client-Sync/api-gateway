export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [2, 'always', 140],
    'footer-leading-blank': [2, 'always'],
    'body-leading-blank': [2, 'always'],
    'signed-off-by': [2, 'always'],
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'docs',
        'style',
        'refactor',
        'perf',
        'test',
        'build',
        'ci',
        'chore',
        'revert',
      ],
    ],
  },
  plugins: [
    {
      rules: {
        'signed-off-by': (parsed) => {
          const { raw } = parsed;
          return [
            raw.includes('Signed-off-by:'),
            'commit must be signed off (use git commit -s or add Signed-off-by: manually)',
          ];
        },
      },
    },
  ],
};
