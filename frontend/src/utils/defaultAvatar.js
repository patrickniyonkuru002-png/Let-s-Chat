export const DEFAULT_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#e5e5ea"/>
      <circle cx="50" cy="40" r="18" fill="#4a4a4f"/>
      <path d="M50 62c-18 0-32 11-32 24v14h64V86c0-13-14-24-32-24z" fill="#4a4a4f"/>
    </svg>`
  );

export const avatarOf = (u) => (u && u.avatar) || DEFAULT_AVATAR;