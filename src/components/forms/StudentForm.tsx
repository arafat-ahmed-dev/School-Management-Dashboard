"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import InputField from "../InputField";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  createStudent,
  getAllClasses,
  getAllParentsForStudentForm,
  StudentFormData as StudentFormValues,
  updateStudent,
  uploadStudentImage,
} from "@/app/actions/actions";
import {
  BLOOD_TYPES,
  BLOOD_TYPE_LABELS,
  bloodTypeSchema,
} from "@/lib/blood-types";

const schema = z.object({
  username: z
    .string()
    .min(3, { message: "Username must be at least 3 characters long!" })
    .max(20, { message: "Username must be at most 20 characters long!" }),
  email: z.string().email({ message: "Invalid email address!" }),
  password: z.string().optional(),
  firstName: z.string().min(1, { message: "First name is required!" }),
  lastName: z.string().min(1, { message: "Last name is required!" }),
  phone: z.string().min(1, { message: "Phone is required!" }),
  address: z.string().min(1, { message: "Address is required!" }),
  bloodType: bloodTypeSchema,
  birthday: z.string().min(1, { message: "Birthday is required!" }),
  sex: z.enum(["male", "female"], { message: "Sex is required!" }),
  classId: z.string().optional(),
  parentId: z.string().optional(),
  img: z.any().optional().refine((files) => {
    if (!files || files.length === 0) return true;
    const file = files instanceof File ? files : files[0];
    return file instanceof File && file.type.startsWith("image/");
  }, { message: "Please select a valid image file" }),
}).superRefine((formData, context) => {
  if (formData.password && formData.password.length < 8) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["password"],
      message: "Password must be at least 8 characters long!",
    });
  }
});

type Inputs = z.infer<typeof schema>;

const StudentForm = ({
  type,
  data,
  onSuccess,
}: {
  type: "create" | "update";
  data?: any;
  onSuccess?: () => void;
}) => {
  // Split name for edit mode
  const initialFirstName = data?.name ? data.name.split(" ")[0] : data?.firstName;
  const initialLastName = data?.name ? data.name.split(" ").slice(1).join(" ") : data?.lastName;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Inputs>({
    resolver: zodResolver(schema),
    defaultValues: {
      classId: data?.classId || "",
      parentId: data?.parentId || "",
    },
  });
  const uploadedImagePath = useRef<{ file: File; path: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [classes, setClasses] = useState<
    Array<{ id: string; name: string; classId: string }>
  >([]);
  const [parents, setParents] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    let active = true;
    Promise.all([getAllClasses(), getAllParentsForStudentForm()])
      .then(([classOptions, parentOptions]) => {
        if (!active) return;
        setClasses(classOptions);
        setParents(parentOptions);
      })
      .catch((error) => {
        console.error("Error loading student form options:", error);
        toast.error("Failed to load classes and parents.");
      });

    return () => {
      active = false;
    };
  }, []);

  const onSubmit = handleSubmit(async (formData) => {
    if (type === "create" && !formData.password) {
      toast.error("Password is required to create a student.");
      return;
    }

    const selectedFile = formData.img instanceof File
      ? formData.img
      : formData.img?.[0];
    const cachedUpload =
      selectedFile instanceof File &&
      uploadedImagePath.current?.file === selectedFile
        ? uploadedImagePath.current
        : null;

    setIsSubmitting(true);
    try {
      let imagePath = cachedUpload?.path || data?.img || undefined;
      if (selectedFile instanceof File && !cachedUpload) {
        const imageFormData = new FormData();
        imageFormData.append("img", selectedFile);
        const uploadResult = await uploadStudentImage(imageFormData);
        if (!uploadResult.success || !uploadResult.imagePath) {
          throw new Error(uploadResult.error || "Failed to upload image.");
        }
        imagePath = uploadResult.imagePath;
        uploadedImagePath.current = { file: selectedFile, path: imagePath };
      }

      const studentData: StudentFormValues = {
        ...formData,
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        img: imagePath,
        classId: formData.classId || "",
        parentId: formData.parentId || "",
      };
      const result = type === "create"
        ? await createStudent(studentData)
        : await updateStudent(data.id, studentData);

      if (!result.success) {
        throw new Error(result.error || "Student could not be saved.");
      }
      uploadedImagePath.current = null;
      toast.success(`Student ${type === "create" ? "created" : "updated"} successfully.`);
      onSuccess?.();
    } catch (error) {
      console.error("Error saving student:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save student.");
    } finally {
      setIsSubmitting(false);
    }
  });

  const imageRegistration = register("img");

  return (
    <form className="flex flex-col gap-8" onSubmit={onSubmit}>
      <h1 className="text-xl font-semibold">
        {type === "create" ? "Create a new student" : "Update student"}
      </h1>
      <span className="text-xs font-medium text-gray-400">
        Authentication Information
      </span>
      <div className="flex flex-wrap justify-between gap-4">
        <div className="flex w-full flex-col gap-2 md:w-1/4">
          <label className="text-xs text-gray-500" htmlFor="classId">Class</label>
          <select
            id="classId"
            className="w-full rounded-md p-2 text-sm ring-[1.5px] ring-gray-300"
            {...register("classId")}
            defaultValue={data?.classId || ""}
          >
            <option value="">Unassigned</option>
            {classes.map((classOption) => (
              <option key={classOption.id} value={classOption.id}>
                {classOption.name} ({classOption.classId})
              </option>
            ))}
          </select>
        </div>
        <div className="flex w-full flex-col gap-2 md:w-1/4">
          <label className="text-xs text-gray-500" htmlFor="parentId">Parent</label>
          <select
            id="parentId"
            className="w-full rounded-md p-2 text-sm ring-[1.5px] ring-gray-300"
            {...register("parentId")}
            defaultValue={data?.parentId || ""}
          >
            <option value="">No parent linked</option>
            {parents.map((parent) => (
              <option key={parent.id} value={parent.id}>{parent.name}</option>
            ))}
          </select>
        </div>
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
          defaultValue={data?.email}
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
            autoComplete: "new-password",
          }}
        />
      </div>
      <span className="text-xs font-medium text-gray-400">
        Personal Information
      </span>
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
        <div className="flex w-full flex-col gap-2 md:w-1/4">
          <label className="text-xs text-gray-500" htmlFor="bloodType">
            Blood Type
          </label>
          <select
            id="bloodType"
            className="w-full rounded-md p-2 text-sm ring-[1.5px] ring-gray-300"
            {...register("bloodType")}
            defaultValue={data?.bloodType || ""}
          >
            <option value="">Select blood type</option>
            {BLOOD_TYPES.map((bloodType) => (
              <option key={bloodType} value={bloodType}>
                {BLOOD_TYPE_LABELS[bloodType]}
              </option>
            ))}
          </select>
          {errors.bloodType?.message && (
            <p className="text-xs text-red-400">{errors.bloodType.message}</p>
          )}
        </div>
        <InputField
          label="Birthday"
          name="birthday"
          defaultValue={
            data?.birthDate
              ? new Date(data.birthDate).toISOString().slice(0, 10)
              : ""
          }
          register={register}
          error={errors.birthday}
          type="date"
        />
        <div className="flex w-full flex-col gap-2 md:w-1/4">
          <label className="text-xs text-gray-500">Sex</label>
          <select
            className="w-full rounded-md p-2 text-sm ring-[1.5px] ring-gray-300"
            {...register("sex")}
            defaultValue={data?.sex?.toLowerCase() || ""}
          >
            <option value="">Select sex</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
          {errors.sex?.message && (
            <p className="text-xs text-red-400">
              {errors.sex.message.toString()}
            </p>
          )}
        </div>
        <div className="flex w-full flex-col justify-center gap-2 md:w-1/4">
          <label
            className="flex cursor-pointer items-center gap-2 text-xs text-gray-500"
            htmlFor="img"
          >
            <Image src="/upload.png" alt="" width={28} height={28} />
            <span>Upload a photo</span>
          </label>
          <input
            type="file"
            id="img"
            accept="image/*"
            {...imageRegistration}
            onChange={(event) => {
              uploadedImagePath.current = null;
              imageRegistration.onChange(event);
            }}
            disabled={isSubmitting}
            className="hidden"
          />
          {errors.img?.message && (
            <p className="text-xs text-red-400">
              {errors.img.message.toString()}
            </p>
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

export default StudentForm;
