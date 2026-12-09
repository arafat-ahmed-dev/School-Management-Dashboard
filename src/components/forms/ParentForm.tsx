
"use client";


import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import InputField from "../InputField";
import Image from "next/image";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
    createParent,
    ParentFormData as ParentFormValues,
    updateParent,
    uploadParentImage,
} from "@/app/actions/actions";


const schema = z.object({
    username: z
        .string()
        .min(3, { message: "Username must be at least 3 characters long!" })
        .max(20, { message: "Username must be at most 20 characters long!" }),
    email: z.string().email({ message: "Invalid email address!" }),
    password: z.string().min(8, {
        message: "Password must be at least 8 characters long!",
    }).or(z.literal("")),
    firstName: z.string().min(1, { message: "First name is required!" }),
    lastName: z.string().min(1, { message: "Last name is required!" }),
    phone: z.string().min(1, { message: "Phone is required!" }),
    address: z.string().min(1, { message: "Address is required!" }),
    img: z.any().optional().refine((files) => {
        if (!files || files.length === 0) return true;
        const file = files instanceof File ? files : files[0];
        return file instanceof File && file.type.startsWith("image/");
    }, { message: "Please select a valid image file" }),
});

type Inputs = z.infer<typeof schema>;



const ParentForm = ({
    type,
    data,
    onSuccess,
}: {
    type: "create" | "update";
    data?: any;
    onSuccess?: () => void;
}) => {
    // Split name into firstName and lastName for edit
    const initialFirstName = useMemo(() => {
        if (data?.firstName) return data.firstName;
        if (data?.name) return data.name.split(" ")[0] || "";
        return "";
    }, [data]);

    const initialLastName = useMemo(() => {
        if (data?.lastName) return data.lastName;
        if (data?.name) return data.name.split(" ").slice(1).join(" ") || "";
        return "";
    }, [data]);

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<Inputs>({
        resolver: zodResolver(schema),
        defaultValues: {
            ...data,
            img: undefined,
            firstName: initialFirstName,
            lastName: initialLastName,
        },
    });
    const [isSubmitting, setIsSubmitting] = useState(false);

    const onSubmit = handleSubmit(async (formData) => {
        if (type === "create" && !formData.password) {
            toast.error("Password is required to create a parent.");
            return;
        }

        setIsSubmitting(true);
        try {
            let imagePath = data?.img || undefined;
            const selectedFile = formData.img instanceof File
                ? formData.img
                : formData.img?.[0];
            if (selectedFile instanceof File) {
                const imageFormData = new FormData();
                imageFormData.append("img", selectedFile);
                const uploadResult = await uploadParentImage(imageFormData);
                if (!uploadResult.success || !uploadResult.imagePath) {
                    throw new Error(uploadResult.error || "Failed to upload image.");
                }
                imagePath = uploadResult.imagePath;
            }

            const parentData: ParentFormValues = {
                ...formData,
                firstName: formData.firstName.trim(),
                lastName: formData.lastName.trim(),
                img: imagePath,
            };
            const result = type === "create"
                ? await createParent(parentData)
                : await updateParent(data.id, parentData);

            if (!result.success) {
                throw new Error(result.error || "Parent could not be saved.");
            }
            toast.success(`Parent ${type === "create" ? "created" : "updated"} successfully.`);
            onSuccess?.();
        } catch (error) {
            console.error("Error saving parent:", error);
            toast.error(error instanceof Error ? error.message : "Failed to save parent.");
        } finally {
            setIsSubmitting(false);
        }
    });

    return (
        <form className="flex flex-col gap-8" onSubmit={onSubmit}>
            <h1 className="text-xl font-semibold">{type === "create" ? "Create a new parent" : "Update parent"}</h1>
            <span className="text-xs font-medium text-gray-400">Authentication Information</span>
            <div className="flex flex-wrap justify-between gap-4">
                <InputField
                    label="Username"
                    name="username"
                    defaultValue={data?.username}
                    register={register}
                    error={errors?.username}
                />
                <InputField
                    label="Email"
                    name="email"
                    defaultValue={data?.email ?? ""}
                    register={register}
                    error={errors?.email}
                />
                <InputField
                    label="Password"
                    name="password"
                    type="password"
                    register={register}
                    error={errors?.password}
                    inputProps={{
                        placeholder: type === "update" ? "Leave empty to keep current password" : "At least 8 characters",
                        autoComplete: "new-password"
                    }}
                />
            </div>
            <span className="text-xs font-medium text-gray-400">Personal Information</span>
            <div className="flex flex-wrap justify-between gap-4">
                <InputField
                    label="First Name"
                    name="firstName"
                    defaultValue={initialFirstName}
                    register={register}
                    error={errors.firstName}
                />
                <InputField
                    label="Last Name"
                    name="lastName"
                    defaultValue={initialLastName}
                    register={register}
                    error={errors.lastName}
                />
                <InputField
                    label="Phone"
                    name="phone"
                    defaultValue={data?.phone}
                    register={register}
                    error={errors.phone}
                />
                <InputField
                    label="Address"
                    name="address"
                    defaultValue={data?.address}
                    register={register}
                    error={errors.address}
                />
                <div className="flex w-full flex-col justify-center gap-2 md:w-1/4">
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-500" htmlFor="img">
                        <Image src="/upload.png" alt="" width={28} height={28} />
                        <span>Upload a photo</span>
                    </label>
                    <input
                        type="file"
                        id="img"
                        accept="image/*"
                        {...register("img")}
                        className="hidden"
                    />
                    {errors.img?.message && (
                        <p className="text-xs text-red-400">{errors.img.message.toString()}</p>
                    )}
                </div>
            </div>
            <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-md bg-blue-400 p-2 text-white disabled:opacity-60"
            >
                {isSubmitting ? "Saving..." : type === "create" ? "Create" : "Update"}
            </button>
        </form>
    );
};

export default ParentForm;
