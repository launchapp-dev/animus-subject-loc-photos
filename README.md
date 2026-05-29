# animus-subject-loc-photos

Library of Congress photos subject backend plugin for Animus.

This plugin uses the public Library of Congress JSON search and item APIs to expose photo collection records as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-loc-photos
```

Optional environment:

- `LOC_QUERY`: photo search query, default `baseball`
- `LOC_FORMAT`: Library of Congress search format path, default `photos`
- `LOC_API_URL`: API base URL, default `https://www.loc.gov`
- `LOC_LOCAL_QUERY`: local post-fetch text filter
- `LOC_LIMIT`: max photos from 1 to 100, default `25`

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
