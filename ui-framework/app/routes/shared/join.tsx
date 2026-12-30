import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { z } from "zod";
import { Landing, REGISTRATION } from "../../components/landing";
import { Logo } from "../../components/logo";
import {
  ErrorNote,
  Field,
  PHONE,
  PLANS,
  rupees,
  Weeks,
} from "../../components/ui";
import { api } from "../../lib/api";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name"),
  email: z.email("Enter a valid email"),
  phone: z.string().trim().regex(PHONE, "Enter a valid phone number"),
  preferredAmount: z.coerce.number(),
  message: z.string().max(500),
  website: z.string(),
});
type FormInput = z.input<typeof schema>;
type FormValues = z.output<typeof schema>;

const TITLE = "VJshri Wealth & Membership | 52-week weekly membership plans";
const DESCRIPTION =
  "Join a 52-week weekly membership: choose a plan, have every payment verified and track each week online.";
export const meta = () => [
  { title: TITLE },
  { name: "description", content: DESCRIPTION },
  { property: "og:title", content: TITLE },
  { property: "og:description", content: DESCRIPTION },
  { property: "og:type", content: "website" },
  { property: "og:image", content: "/logo.svg" },
];

export default function Join() {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      preferredAmount: 100,
      message: "",
      website: "",
    },
  });
  const send = useMutation({
    mutationFn: (v: FormValues) =>
      api<{ message: string }>("/public/leads", "POST", v),
  });
  const weekly = Number(watch("preferredAmount"));
  const saved = weekly * 52;

  return (
    <>
      <header className="top">
        <Logo />
        <Link className="btn quiet small" to="/login">
          Sign in
        </Link>
      </header>
      <main className="page join">
        <section className="hero">
          <h1>A little every week, for 52 weeks</h1>
          <img
            className="hero-img"
            src="/savings.svg"
            width="480"
            height="260"
            alt="Weekly contributions adding up over 52 weeks"
          />
          <p>
            Pick a weekly amount and send a request. The admin will contact you
            about the next steps.
          </p>
          <Weeks />
          <p className="total">
            {rupees(weekly)} × 52 weeks = <strong>{rupees(saved)}</strong>
          </p>
          {REGISTRATION && (
            <p>
              With the 6% maturity benefit:{" "}
              <strong>{rupees(saved * 1.06)}</strong>
            </p>
          )}
          <p className="muted">
            Estimate for all weeks paid on time. Final plan terms are confirmed
            by the admin.
          </p>
        </section>
        <section className="card" id="join">
          {send.isSuccess ? (
            <>
              <h2>Request sent</h2>
              <p>{send.data.message}.</p>
            </>
          ) : (
            <form method="post" onSubmit={handleSubmit((v) => send.mutate(v))} noValidate>
              <fieldset>
                <legend>Weekly amount</legend>
                <div className="chips">
                  {PLANS.map((p) => (
                    <label
                      key={p}
                      className={weekly === p ? "chip on" : "chip"}
                    >
                      <input
                        type="radio"
                        value={p}
                        {...register("preferredAmount")}
                      />
                      {rupees(p)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Name" error={errors.name?.message}>
                <input autoComplete="name" {...register("name")} />
              </Field>
              <Field label="Email" error={errors.email?.message}>
                <input
                  type="email"
                  autoComplete="email"
                  {...register("email")}
                />
              </Field>
              <Field label="Phone" error={errors.phone?.message}>
                <input type="tel" autoComplete="tel" {...register("phone")} />
              </Field>
              <Field label="Message (optional)" error={errors.message?.message}>
                <textarea rows={3} {...register("message")} />
              </Field>
              <input
                className="hp"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden
                {...register("website")}
              />
              <ErrorNote error={send.error} />
              <button className="btn" disabled={send.isPending}>
                Send request
              </button>
            </form>
          )}
        </section>
      </main>
      <Landing />
    </>
  );
}
