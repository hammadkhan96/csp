interface IdenfoLogoProps {
  variant?: "purple" | "white";
  className?: string;
}

export default function IdenfoLogo({ variant = "purple", className = "" }: IdenfoLogoProps) {
  void variant;
  const src = "/logo.webp";
  return (
    <img
      src={src}
      alt="GITPAC"
      className={className}
      draggable={false}
    />
  );
}
