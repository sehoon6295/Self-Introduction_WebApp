// AppSync GraphQL endpoint for the reviews feature (S05).
// API Key auth, per the plan doc - resolvers only expose listReviews / createReview
// and the IAM role behind them is scoped to PutItem+Query on ReviewTable and
// GetItem+UpdateItem on InviteTable (no update/delete of reviews).
var AWS_CONFIG = {
  graphqlEndpoint: "https://yrah5oprrbcghnr32e4dpryxpq.appsync-api.ap-northeast-2.amazonaws.com/graphql",
  apiKey: "da2-yvrwtsjrgzcb7focb4jiwmd5nm"
};
