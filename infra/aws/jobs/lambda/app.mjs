import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

const ssm = new SSMClient({});
const REQUEST_TIMEOUT_MS = 50_000;
let secret;

async function jobsSecret() {
  if (!secret) {
    const { Parameter } = await ssm.send(
      new GetParameterCommand({ Name: process.env.JOBS_SECRET_PARAM, WithDecryption: true }),
    );
    secret = Parameter?.Value;
  }
  if (!secret) throw new Error("jobs secret parameter is empty");
  return secret;
}

export async function callApp(path, init = {}) {
  const response = await fetch(`${process.env.APP_URL}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${await jobsSecret()}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}
