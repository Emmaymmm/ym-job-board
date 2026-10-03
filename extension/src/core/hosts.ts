/** Built-in job platforms (static content scripts + host permissions in the manifest). */
export const ATS_HOSTS = [/(^|\.)greenhouse\.io$/, /(^|\.)lever\.co$/, /(^|\.)ashbyhq\.com$/, /(^|\.)myworkdayjobs\.com$/, /(^|\.)myworkdaysite\.com$/]
export const isAtsHost = (host: string) => ATS_HOSTS.some((re) => re.test(host))
