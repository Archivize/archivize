/* eslint-disable @typescript-eslint/require-await */
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
import { shield } from 'graphql-shield'

const permissions = shield({
  Query: {
    // me: isAuthenticated,
    // article: and(isAuthenticated, isFullUser),
    // articles: and(isAuthenticated, isFullUser),
  },
})

export default permissions
