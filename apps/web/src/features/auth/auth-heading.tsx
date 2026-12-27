interface AuthHeadingProps {
  title: string;
  description: string;
  descriptionId?: string;
}

/** The first beat of every page in `AuthLayout`. */
export function AuthHeading({ title, description, descriptionId }: AuthHeadingProps) {
  return (
    <div className="auth-enter text-center">
      <h1 className="auth-headline text-[min(1.875rem,12vw)] leading-[1.2] max-[22rem]:text-[min(1.6875rem,12vw)]">
        {title}
      </h1>
      <p id={descriptionId} className="mt-2 text-balance text-muted-foreground">
        {description}
      </p>
    </div>
  );
}
