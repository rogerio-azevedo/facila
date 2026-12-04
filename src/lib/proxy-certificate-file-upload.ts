export async function createProxyCertificateUpload(params: {
  file: File;
  password: string;
  label?: string;
}): Promise<{
  id: string;
  label: string;
  holderType: "cpf" | "cnpj";
  holderDocument: string;
  holderName: string;
  expiresAt: string;
}> {
  const formData = new FormData();
  formData.append("file", params.file);
  formData.append("password", params.password);
  if (params.label?.trim()) {
    formData.append("label", params.label.trim());
  }

  const response = await fetch("/api/proxy-certificates", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? "Não foi possível cadastrar o certificado do procurador");
  }

  return (await response.json()) as {
    id: string;
    label: string;
    holderType: "cpf" | "cnpj";
    holderDocument: string;
    holderName: string;
    expiresAt: string;
  };
}

export async function replaceProxyCertificateFile(
  id: string,
  file: File,
  password: string,
): Promise<void> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("password", password);

  const response = await fetch(`/api/proxy-certificates/${id}`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? "Não foi possível substituir o certificado");
  }
}

export async function removeProxyCertificate(id: string): Promise<void> {
  const response = await fetch(`/api/proxy-certificates/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? "Não foi possível remover o certificado");
  }
}

export async function fetchProxyCertificatePassword(id: string): Promise<string> {
  const response = await fetch(`/api/proxy-certificates/${id}?part=password`);

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? "Não foi possível obter a senha do certificado");
  }

  const payload = (await response.json()) as { password?: string };
  if (!payload.password) {
    throw new Error("Senha do certificado indisponível");
  }
  return payload.password;
}

export async function downloadProxyCertificate(id: string, fileName: string): Promise<void> {
  const response = await fetch(`/api/proxy-certificates/${id}`);

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(payload?.error ?? "Não foi possível baixar o certificado");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}
