// Reviewed npm release artifacts for Expo 55.0.32. These are upstream files,
// not SDK 52 replacement anchors. SDK 55 is verified without modifying them.
export const expo55BuildProfile = [
  {
    name: 'expo', from: null, version: '55.0.32',
    integrity: 'sha512-w0Y4tstI6+s67Icsrw8/EHnqLPJEtYAikQq2UlWLN0cSEWmQOD5KuxSwmJmNf+4m5aUuWKExwr4B9pw8vLnpHQ==',
    files: {},
  },
  {
    name: '@expo/cli', from: 'expo', version: '55.0.37',
    integrity: 'sha512-ennGX6iY1Ba/88cKWomD7xCIPEY0FDU14zAHyFpQTQV+9vg32i45sCRzOWUqkDXuZq4QzzznNqq87eFnlKfh/A==',
    files: {
      'package.json': '4e46a1d14fe26682da46ce2720812abaedcf4c19ebe04cf36c4acd8fe9ecdb2d',
      'build/src/utils/tar.js': '955f555d3b5e50d59dd62d456ae9251032935b4fe1c6c91199ea21e0cf285fac',
      'build/src/utils/npm.js': '7d05887dc105f1a8a9e61d913e7df26ca83f049178950e6f01e872e6d949de35',
    },
  },
  {
    name: '@expo/metro-config', from: 'expo', version: '55.0.27',
    integrity: 'sha512-oikn1NPFpQgNqL/HTqA6oAG2Af/BwldIezlecTidc8D+fkFgLFKkZHUq1Hh1g/vuCPGTQNWDlHla13dAgYwRvg==',
    files: { 'package.json': '0db2d5f6d273e9025d99450599516b83f6e3f500cc33012077f48d7c8538a2f3' },
  },
  {
    name: 'multitars', from: '@expo/cli', version: '1.0.2',
    integrity: 'sha512-6GwVw5eLi9sThdtlS4PKwC7yRLaf45pYhIEzKBHdKxi+YOXGKFX8acIniH+Uh/+k9mS2lQOupTccjoe5r0/1IQ==',
    files: {
      'package.json': 'f93a2a1852ad5921143b27361d908ceb15f4555070827e8c1c2ba2a87d545b79',
      'dist/multitars.js': '1132dbae11957b45bfce3b28c72d7e7e5ccda5a921f314e54c8c0483da7781f2',
    },
  },
  {
    name: '@expo/metro', from: '@expo/cli', version: '55.1.2',
    integrity: 'sha512-EOBoqqX4jD7JvHBHKDoek8SmWyAFPuJePyDSqIAhIjOCPAM67fVxd4+pCXJ6SDK1P9so55v2iTFBwCoeCmEj4Q==',
    files: {
      'package.json': 'dca7a60597e7e7e0e3389e7d4997403d64721534bf2af065958ffea05c3320ea',
      'metro/Assets.js': '9c7155004a7431feda982b467442c04426559ffacab15de2db01d1e1b5ac69d6',
    },
  },
  {
    name: '@expo/metro', from: '@expo/metro-config', version: '55.1.2',
    integrity: 'sha512-EOBoqqX4jD7JvHBHKDoek8SmWyAFPuJePyDSqIAhIjOCPAM67fVxd4+pCXJ6SDK1P9so55v2iTFBwCoeCmEj4Q==',
    files: {},
  },
  {
    name: 'metro', from: '@expo/metro', version: '0.83.8',
    integrity: 'sha512-ZbJDJCDlvv0O3QHVbhZkyP2/DtebfEoDZ3wVyYHgu6Uoy6DmmE/bis6lIDBYh+kWPuaueJDegyutPjkIBLtZDQ==',
    files: {
      'package.json': 'dab932f280c4659b761953608dd9334254bb99da9f4be516612c8cda42af1b68',
      'src/Assets.js': '9f7631691c4d2ed69915dba7d64d710d0d9ac4989dfc0483044a13b135a9e289',
      'src/lib/imageSize.js': '0d730a1748d389687e7d05768a91475510aec7a2427eafc8c345bbc1d3fa45eb',
    },
  },
];
