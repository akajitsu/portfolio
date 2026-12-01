import { profile as portfolioProfile, socials } from "@/data/profile";

// The universe reads the portfolio's profile (src/data/profile.ts): edit it
// there and both experiences update.

export { socials };

export const profile = {
  ...portfolioProfile,
  /** The line under the name: the portfolio's own hero subline. */
  role: portfolioProfile.headline.join(" "),
};
